import sharp from "sharp";
import { connectDB, disconnectDB } from "@/server/db/connect";
import {
  AgeingPolicyModel,
  CampusLocationModel,
  CategoryModel,
  ClaimModel,
  CustodyEventModel,
  FeatureFlagModel,
  HandoverModel,
  ItemModel,
  ItemPrivateDetailsModel,
  MatchModel,
  NotificationModel,
  UserModel,
  VerificationAttemptModel,
} from "@/server/models";
import { hashPassword } from "@/server/security/password";
import { processAndStoreItemImage } from "@/server/services/imageService";
import { itemService } from "@/server/services/itemService";
import { matchingService } from "@/server/services/matchingService";
import { claimService } from "@/server/services/claimService";
import { handoverService } from "@/server/services/handoverService";
import { custodyService } from "@/server/services/custodyService";
import { notificationBus } from "@/server/providers/notification";
import type { AuthenticatedActor } from "@/server/policies/guards";
import { logger } from "@/lib/logger";

type SamplePhotoKind = "laptop" | "headphones" | "backpack" | "keys" | "wallet" | "bottle";

function buildItemSvg(kind: SamplePhotoKind): string {
  const scenes: Record<SamplePhotoKind, string> = {
    laptop: `
      <rect width="480" height="360" fill="#d8cfc2"/>
      <ellipse cx="240" cy="288" rx="165" ry="24" fill="#b8ae9f"/>
      <rect x="115" y="75" width="250" height="165" rx="10" fill="#2c313a" stroke="#9aa3b2" stroke-width="6"/>
      <rect x="130" y="90" width="220" height="132" rx="4" fill="#3b82f6"/>
      <circle cx="240" cy="148" r="32" fill="#f59e0b" opacity="0.85"/>
      <polygon points="88,242 392,242 420,282 60,282" fill="#cfd6df" stroke="#94a3b8" stroke-width="3"/>
      <rect x="120" y="250" width="240" height="16" rx="3" fill="#475569"/>
      <rect x="205" y="269" width="70" height="10" rx="2" fill="#94a3b8"/>`,
    headphones: `
      <rect width="480" height="360" fill="#e5e0d8"/>
      <ellipse cx="240" cy="295" rx="130" ry="20" fill="#c7bfb3"/>
      <path d="M135 200 C135 90, 345 90, 345 200" fill="none" stroke="#1f2937" stroke-width="24" stroke-linecap="round"/>
      <rect x="108" y="182" width="54" height="92" rx="24" fill="#111827" stroke="#4b5563" stroke-width="5"/>
      <rect x="318" y="182" width="54" height="92" rx="24" fill="#111827" stroke="#4b5563" stroke-width="5"/>
      <circle cx="135" cy="228" r="10" fill="#d97706"/>
      <circle cx="345" cy="228" r="10" fill="#d97706"/>`,
    backpack: `
      <rect width="480" height="360" fill="#dfe4ea"/>
      <ellipse cx="240" cy="312" rx="120" ry="18" fill="#bcc5d0"/>
      <path d="M185 88 C185 45, 295 45, 295 88" fill="none" stroke="#1e3a8a" stroke-width="14" stroke-linecap="round"/>
      <rect x="140" y="82" width="200" height="224" rx="44" fill="#1d4ed8" stroke="#1e3a8a" stroke-width="6"/>
      <rect x="166" y="178" width="148" height="98" rx="18" fill="#1e40af" stroke="#93c5fd" stroke-width="3"/>
      <rect x="175" y="142" width="130" height="10" rx="5" fill="#fbbf24"/>
      <circle cx="314" cy="196" r="11" fill="#f97316"/>`,
    keys: `
      <rect width="480" height="360" fill="#d9d2c7"/>
      <circle cx="195" cy="145" r="44" fill="none" stroke="#94a3b8" stroke-width="12"/>
      <rect x="218" y="162" width="130" height="28" rx="6" transform="rotate(24 218 162)" fill="#d97706" stroke="#92400e" stroke-width="3"/>
      <rect x="148" y="178" width="115" height="24" rx="5" transform="rotate(64 148 178)" fill="#cbd5e1" stroke="#64748b" stroke-width="3"/>
      <rect x="108" y="138" width="76" height="46" rx="10" transform="rotate(-18 108 138)" fill="#1e293b"/>
      <circle cx="132" cy="155" r="7" fill="#38bdf8"/>`,
    wallet: `
      <rect width="480" height="360" fill="#e6dfd5"/>
      <ellipse cx="245" cy="275" rx="145" ry="22" fill="#c7bfb3"/>
      <rect x="112" y="108" width="256" height="156" rx="18" fill="#7c2d12" stroke="#431407" stroke-width="6"/>
      <rect x="124" y="120" width="232" height="132" rx="12" fill="none" stroke="#fdba74" stroke-width="2" stroke-dasharray="8 6"/>
      <rect x="150" y="92" width="110" height="36" rx="6" fill="#2563eb"/>
      <rect x="274" y="96" width="72" height="32" rx="4" fill="#16a34a"/>
      <rect x="284" y="168" width="92" height="38" rx="8" fill="#9a3412" stroke="#fed7aa" stroke-width="2"/>`,
    bottle: `
      <rect width="480" height="360" fill="#dce5df"/>
      <ellipse cx="240" cy="316" rx="78" ry="14" fill="#b4c2b8"/>
      <rect x="206" y="48" width="68" height="34" rx="8" fill="#1f2937"/>
      <rect x="182" y="80" width="116" height="232" rx="22" fill="#15803d" stroke="#14532d" stroke-width="5"/>
      <rect x="182" y="210" width="116" height="42" fill="#f59e0b"/>
      <circle cx="240" cy="148" r="22" fill="#dcfce7"/>`,
  };

  return `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360">${scenes[kind]}</svg>`;
}

async function makeSampleItemPhoto(kind: SamplePhotoKind) {
  const png = await sharp(Buffer.from(buildItemSvg(kind)))
    .png()
    .toBuffer();
  return processAndStoreItemImage(png, "image/png");
}

async function makeSignatureDataUrl(): Promise<string> {
  const png = await sharp({
    create: { width: 240, height: 90, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } },
  })
    .png()
    .toBuffer();
  return `data:image/png;base64,${png.toString("base64")}`;
}

export async function runSeed(clean = true) {
  console.log("[seed] syncing indexes and cleaning collections:", clean);
  await ClaimModel.syncIndexes();
  if (clean) {
    await Promise.all([
      UserModel.deleteMany({}),
      CategoryModel.deleteMany({}),
      CampusLocationModel.deleteMany({}),
      ItemModel.deleteMany({}),
      ItemPrivateDetailsModel.deleteMany({}),
      MatchModel.deleteMany({}),
      ClaimModel.deleteMany({}),
      VerificationAttemptModel.deleteMany({}),
      HandoverModel.deleteMany({}),
      CustodyEventModel.deleteMany({}),
      NotificationModel.deleteMany({}),
      AgeingPolicyModel.deleteMany({}),
      FeatureFlagModel.deleteMany({}),
    ]);
  }

  const demoPasswordHash = await hashPassword("CampusUser123!");
  const [student, security, admin, maya] = await UserModel.create([
    {
      email: "student@lpu.in",
      name: "Aarav Sharma",
      passwordHash: demoPasswordHash,
      role: "MEMBER",
      campusId: "12304512",
      department: "School of Computer Science & Engineering",
      emailVerifiedAt: new Date(),
    },
    {
      email: "security@lpu.in",
      name: "Inspector Harpreet Singh",
      passwordHash: demoPasswordHash,
      role: "SECURITY",
      campusId: "LPU-SEC-102",
      department: "Division of Campus Safety (Block 14)",
      emailVerifiedAt: new Date(),
    },
    {
      email: "admin@lpu.in",
      name: "Neha Verma",
      passwordHash: demoPasswordHash,
      role: "ADMIN",
      campusId: "LPU-ADM-001",
      department: "Division of Student Welfare",
      emailVerifiedAt: new Date(),
    },
    {
      email: "maya@lpu.in",
      name: "Maya Nair",
      passwordHash: demoPasswordHash,
      role: "MEMBER",
      campusId: "12308891",
      department: "School of Bioengineering",
      emailVerifiedAt: new Date(),
    },
  ]);

  const toActor = (u: typeof admin): AuthenticatedActor => ({
    id: u!._id.toString(),
    email: u!.email,
    name: u!.name,
    role: u!.role,
    tokenVersion: u!.tokenVersion,
    forcePasswordReset: false,
    locale: "en",
  });

  const adminActor = toActor(admin!);
  const securityActor = toActor(security!);
  const studentActor = toActor(student!);
  const mayaActor = toActor(maya!);
  console.log("[seed] created LPU users");

  const categories = await CategoryModel.create([
    {
      name: "Electronics",
      slug: "electronics",
      sensitiveTerms: ["imei", "passcode", "serial"],
      defaultAgeingNotifyDays: 30,
      defaultAgeingDisposeDays: 60,
    },
    {
      name: "Backpacks & Bags",
      slug: "backpacks-bags",
      sensitiveTerms: ["locker", "combination"],
      defaultAgeingNotifyDays: 30,
      defaultAgeingDisposeDays: 60,
    },
    {
      name: "Keys & Access Cards",
      slug: "keys-cards",
      sensitiveTerms: ["pin", "room"],
      defaultAgeingNotifyDays: 21,
      defaultAgeingDisposeDays: 45,
    },
    {
      name: "Wallets & LPU IDs",
      slug: "wallets-ids",
      sensitiveTerms: ["regno", "aadhaar", "pan", "license"],
      defaultAgeingNotifyDays: 14,
      defaultAgeingDisposeDays: 45,
    },
    {
      name: "Bottles & Accessories",
      slug: "bottles-accessories",
      sensitiveTerms: [],
      defaultAgeingNotifyDays: 30,
      defaultAgeingDisposeDays: 60,
    },
    {
      name: "Books & Calculators",
      slug: "books-calculators",
      sensitiveTerms: [],
      defaultAgeingNotifyDays: 30,
      defaultAgeingDisposeDays: 60,
    },
  ]);

  const locations = await CampusLocationModel.create([
    {
      name: "Uni Centre Block 14 — Security Desk",
      code: "UNI-14",
      building: "Uni Centre Block 14",
      zone: "Central Campus",
      publicAreaLabel: "Central Campus — Uni Centre Area",
      lat: 31.2546,
      lng: 75.7047,
    },
    {
      name: "Central Library (Block 37)",
      code: "LIB-37",
      building: "Block 37 Central Library",
      zone: "Academic North",
      publicAreaLabel: "Academic North — Block 37 Library",
      lat: 31.2558,
      lng: 75.7059,
    },
    {
      name: "Block 32 CSE & Innovation Lab",
      code: "CSE-32",
      building: "Block 32 (CSE)",
      zone: "Academic East",
      publicAreaLabel: "Academic East — Blocks 32–34",
      lat: 31.2562,
      lng: 75.7076,
    },
    {
      name: "Shanti Devi Mittal Auditorium",
      code: "AUD-01",
      building: "Mittal Auditorium",
      zone: "Central Campus",
      publicAreaLabel: "Central Campus — Auditorium Complex",
      lat: 31.2538,
      lng: 75.7032,
    },
    {
      name: "Uni Mall & Food Court",
      code: "UMALL-1",
      building: "Uni Mall",
      zone: "Student Hub",
      publicAreaLabel: "Student Hub — Uni Mall Plaza",
      lat: 31.2528,
      lng: 75.7024,
    },
    {
      name: "Hostel Precinct Security Gate (BH-1 / GH-3)",
      code: "HST-01",
      building: "Hostel Gate Complex",
      zone: "Residential West",
      publicAreaLabel: "Residential West — Hostel Precinct",
      lat: 31.2512,
      lng: 75.6998,
    },
  ]);

  await AgeingPolicyModel.create({
    scope: "GLOBAL",
    notifyAfterDays: 30,
    disposeAfterDays: 60,
    active: true,
  });

  await FeatureFlagModel.create([
    { key: "matchingStrategy", value: "hybrid", description: "Hybrid lexical + semantic + pHash matching" },
    { key: "otpChannel", value: "in-app+email", description: "Delivery channel for handover OTP" },
    { key: "demoMode", value: true, description: "Show demo quick-login banner" },
  ]);

  const laptopImg = await makeSampleItemPhoto("laptop");
  const headphonesImg = await makeSampleItemPhoto("headphones");
  const backpackImg = await makeSampleItemPhoto("backpack");
  const keysImg = await makeSampleItemPhoto("keys");
  const walletImg = await makeSampleItemPhoto("wallet");
  const bottleImg = await makeSampleItemPhoto("bottle");
  console.log("[seed] generated blurred & thumbnail item photos");

  const sampleFoundTemplates = [
    { title: "Silver MacBook Air M2 13\"", cat: 0, loc: 1, color: "Silver", brand: "Apple", img: laptopImg, q1: ["What sticker is on the laptop lid?", "LPU TechFest"], q2: ["Last 4 digits of serial?", "4491"] },
    { title: "Black Boat / Sony Wireless Headphones", cat: 0, loc: 2, color: "Black", brand: "Sony", img: headphonesImg, q1: ["What item is inside the carrying pouch?", "USB-C cable"], q2: ["Any mark on left earcup?", "Tiny silver scratch"] },
    { title: "Navy Wildcraft Laptop Backpack", cat: 1, loc: 1, color: "Navy", brand: "Wildcraft", img: backpackImg, q1: ["What textbook is in front pocket?", "Data Structures"], q2: ["Keychain color on zipper?", "Orange carabiner"] },
    { title: "Hostel Room & Bike Keyring Set", cat: 2, loc: 5, color: "Silver", brand: "Hero", img: keysImg, q1: ["How many keys on the ring?", "3"], q2: ["What tag is attached?", "Blue hostel tag"] },
    { title: "Brown Leather Wallet & LPU ID Sleeve", cat: 3, loc: 4, color: "Brown", brand: "Fossil", img: walletImg, q1: ["Which metro/transit card is inside?", "Jalandhar Metro"], q2: ["First name on card?", "Maya"] },
    { title: "Green Milton Insulated Flask", cat: 4, loc: 3, color: "Green", brand: "Milton", img: bottleImg, q1: ["Which sticker is near the base?", "NSS LPU"], q2: ["Cap style?", "Flip straw lid"] },
  ];

  const createdFoundIds: string[] = [];

  console.log("[seed] creating 24 LPU FOUND items...");
  for (let i = 0; i < 24; i++) {
    const tpl = sampleFoundTemplates[i % sampleFoundTemplates.length]!;
    const loc = locations[(tpl.loc + i) % locations.length]!;
    const cat = categories[tpl.cat]!;
    const daysAgo = i < 2 ? 42 : i < 4 ? 68 : (i % 12) + 1;
    const occurredAt = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);

    const created = await itemService.createReport(
      {
        type: "FOUND",
        title: `${tpl.title} #${i + 1}`,
        description: `Turned in ${tpl.color.toLowerCase()} ${tpl.brand} item found near ${loc.building} common lobby.`,
        categoryId: cat._id.toString(),
        locationId: loc._id.toString(),
        occurredAt,
        images: [tpl.img],
        attributes: { color: tpl.color, brand: tpl.brand, size: "Standard" },
        privateDetails: {
          serialNumber: `LPU-SEC-${1000 + i}`,
          exactSpot: `Rack B-${i + 1} at Block 14 Desk`,
          notes: `Verified LPU intake #${i + 1}`,
        },
        verificationQuestions: [
          { prompt: tpl.q1[0]!, expectedAnswer: tpl.q1[1]!, tolerance: "FUZZY" },
          { prompt: tpl.q2[0]!, expectedAnswer: tpl.q2[1]!, tolerance: "FUZZY" },
        ],
      },
      i % 2 === 0 ? studentActor : securityActor,
    );

    createdFoundIds.push(created.id);

    if (daysAgo > 20) {
      await ItemModel.updateOne({ _id: created.id }, { $set: { createdAt: occurredAt } });
    }

    if (i % 3 === 0) {
      await custodyService.recordSecurityCustodyAction({
        itemId: created.id,
        eventType: "RECEIVED_BY_SECURITY",
        actorId: securityActor.id,
        actorRole: "SECURITY",
        locationId: loc._id.toString(),
        locationLabel: "Uni Centre Block 14 Security Vault",
        notes: "Logged into LPU Block 14 custody",
        newStatus: "IN_CUSTODY",
      });
    }
  }

  console.log("[seed] creating 12 LPU LOST items...");
  const lostTemplates = [
    { title: "Silver MacBook Air M2 13\"", cat: 0, loc: 1, color: "Silver", brand: "Apple", img: laptopImg },
    { title: "Black Sony Wireless Headphones", cat: 0, loc: 2, color: "Black", brand: "Sony", img: headphonesImg },
    { title: "Navy Wildcraft Backpack", cat: 1, loc: 1, color: "Navy", brand: "Wildcraft", img: backpackImg },
    { title: "Hostel & Bike Keys with Blue Tag", cat: 2, loc: 5, color: "Silver", brand: "Hero", img: keysImg },
  ];

  for (let i = 0; i < 12; i++) {
    const tpl = lostTemplates[i % lostTemplates.length]!;
    const loc = locations[tpl.loc]!;
    const cat = categories[tpl.cat]!;
    await itemService.createReport(
      {
        type: "LOST",
        title: `${tpl.title} (Lost Notice #${i + 1})`,
        description: `Misplaced ${tpl.color.toLowerCase()} ${tpl.brand} item around ${loc.building} at LPU.`,
        categoryId: cat._id.toString(),
        locationId: loc._id.toString(),
        occurredAt: new Date(Date.now() - (i + 2) * 3600 * 1000),
        images: [tpl.img],
        attributes: { color: tpl.color, brand: tpl.brand },
      },
      i % 2 === 0 ? studentActor : mayaActor,
    );
  }

  for (const fid of createdFoundIds.slice(0, 6)) {
    await matchingService.evaluateMatchesForItem(fid);
  }

  console.log("[seed] completing sample LPU handover...");
  const completedItemId = createdFoundIds[0]!;
  const prompts = await itemService.getQuestionPromptsForClaim(completedItemId);
  const claimRes = await claimService.submitVerificationClaim(
    completedItemId,
    {
      answers: [
        { questionId: prompts[0]!.questionId, answer: "LPU TechFest" },
        { questionId: prompts[1]!.questionId, answer: "4491" },
      ],
    },
    mayaActor,
  );
  let capturedOtp: string | null = null;
  const onOtpEvent = (payload: { type?: string; body?: string }) => {
    if (payload.type === "HANDOVER_OTP" && payload.body) {
      const m = payload.body.match(/\b(\d{6})\b/);
      if (m?.[1]) capturedOtp = m[1];
    }
  };
  notificationBus.on(`user:${mayaActor.id}`, onOtpEvent);
  await handoverService.startHandover(claimRes.claim._id.toString(), securityActor);
  notificationBus.off(`user:${mayaActor.id}`, onOtpEvent);

  if (capturedOtp) {
    await handoverService.completeHandover(
      claimRes.claim._id.toString(),
      {
        otp: capturedOtp,
        signatureDataUrl: await makeSignatureDataUrl(),
        idCheckNote: "Verified LPU UMS ID 12308891",
      },
      securityActor,
    );
  }

  logger.info(
    {
      users: 4,
      categories: categories.length,
      locations: locations.length,
      foundItems: createdFoundIds.length,
      lostItems: 12,
      completedHandoverItemId: completedItemId,
    },
    "LPU Seed complete",
  );

  return {
    adminId: adminActor.id,
    studentId: studentActor.id,
    securityId: securityActor.id,
    completedItemId,
  };
}

if (require.main === module) {
  (async () => {
    await connectDB();
    await runSeed(true);
    await disconnectDB();
    process.exit(0);
  })().catch((err) => {
    logger.error({ err }, "Seed failed");
    process.exit(1);
  });
}
