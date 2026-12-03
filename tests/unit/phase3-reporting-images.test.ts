import { describe, it, expect } from "vitest";
import sharp from "sharp";
import {
  detectImageMagicBytes,
  processAndStoreItemImage,
} from "@/server/services/imageService";
import { getStorageProvider } from "@/server/providers/storage";
import { itemService } from "@/server/services/itemService";
import { taxonomyService } from "@/server/services/taxonomyService";
import { UserModel, ItemPrivateDetailsModel, CustodyEventModel } from "@/server/models";
import { hashPassword } from "@/server/security/password";
import { createItemSchema } from "@/server/validators/item";

describe("Phase 3: Reporting, Taxonomy, and Image Pipeline", () => {
  it("rejects invalid magic bytes and processes valid PNG into stripped WebP variants + pHash", async () => {
    const fakeSvg = Buffer.from("<svg><script>alert(1)</script></svg>");
    expect(detectImageMagicBytes(fakeSvg)).toBeNull();
    await expect(processAndStoreItemImage(fakeSvg, "image/png")).rejects.toThrow(/signature/);

    // Create a real 64x64 PNG with EXIF-like metadata via Sharp
    const samplePng = await sharp({
      create: {
        width: 64,
        height: 64,
        channels: 3,
        background: { r: 20, g: 120, b: 220 },
      },
    })
      .png()
      .toBuffer();

    expect(detectImageMagicBytes(samplePng)).toBe("image/png");

    const stored = await processAndStoreItemImage(samplePng, "image/png");
    expect(stored.mimeType).toBe("image/webp");
    expect(stored.originalKey).toMatch(/^orig\/.*\.webp$/);
    expect(stored.thumbKey).toMatch(/^thumb\/.*\.webp$/);
    expect(stored.blurredKey).toMatch(/^blurred\/.*\.webp$/);
    expect(stored.pHash).toMatch(/^[0-9a-f]{16}$/);

    const storage = getStorageProvider();
    const blurredObj = await storage.getObject(stored.blurredKey);
    expect(blurredObj).toBeTruthy();
    const meta = await sharp(blurredObj!.data).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.exif).toBeUndefined();
  });

  it("creates a FOUND item with encrypted private details and custody event, and redacts public output", async () => {
    const admin = await UserModel.create({
      email: "admin-p3@campus.edu",
      name: "Admin",
      passwordHash: await hashPassword("AdminPass123!"),
      role: "ADMIN",
    });
    const student = await UserModel.create({
      email: "finder-p3@campus.edu",
      name: "Finder",
      passwordHash: await hashPassword("FinderPass123!"),
      role: "MEMBER",
    });

    const cat = await taxonomyService.createCategory(
      {
        name: "Electronics",
        slug: "electronics-p3",
        defaultAgeingNotifyDays: 30,
        defaultAgeingDisposeDays: 60,
        sensitiveTerms: ["Passcode"],
        active: true,
      },
      admin._id.toString(),
    );
    const loc = await taxonomyService.createLocation(
      {
        name: "Science Hall Room 204",
        code: "SCI-204",
        building: "Science Hall",
        zone: "North Campus",
        publicAreaLabel: "North Campus — Science Area",
        active: true,
      },
      admin._id.toString(),
    );

    // Fails if < 2 verification questions
    const invalid = createItemSchema.safeParse({
      type: "FOUND",
      title: "iPhone 15",
      description: "Found phone near desk with Passcode written on sticky note SN991827",
      categoryId: cat._id.toString(),
      locationId: loc._id.toString(),
      occurredAt: new Date(),
      privateDetails: { serialNumber: "SN991827" },
      verificationQuestions: [{ prompt: "What color is case?", expectedAnswer: "Blue", tolerance: "FUZZY" }],
    });
    expect(invalid.success).toBe(false);

    const validInput = createItemSchema.parse({
      type: "FOUND",
      title: "iPhone 15",
      description: "Found phone near desk with Passcode note and ID SN991827",
      categoryId: cat._id.toString(),
      locationId: loc._id.toString(),
      occurredAt: new Date(),
      attributes: { color: "Black", brand: "Apple" },
      privateDetails: { serialNumber: "SECRET-SERIAL-8842", wallpaper: "Golden Gate Bridge" },
      verificationQuestions: [
        { prompt: "What is on the lock screen wallpaper?", expectedAnswer: "Golden Gate Bridge", tolerance: "FUZZY" },
        { prompt: "What are the last 4 digits of serial?", expectedAnswer: "8842", tolerance: "EXACT" },
      ],
    });

    const actor = {
      id: student._id.toString(),
      email: student.email,
      name: student.name,
      role: "MEMBER" as const,
      tokenVersion: 0,
      forcePasswordReset: false,
      locale: "en" as const,
    };

    const created = await itemService.createReport(validInput, actor);
    expect(created.redactedDescription).toContain("[REDACTED]");
    expect(created.redactedDescription).toContain("[REDACTED_ID]");

    // Private details stored separately and encrypted
    const privDoc = await ItemPrivateDetailsModel.findOne({ itemId: created.id }).lean();
    expect(privDoc).toBeTruthy();
    expect(privDoc?.ciphertext).not.toContain("SECRET-SERIAL-8842");

    // Custody event appended
    const custody = await CustodyEventModel.find({ itemId: created.id });
    expect(custody.length).toBe(1);
    expect(custody[0]?.eventType).toBe("REPORTED_FOUND");

    // Public viewer never sees privateDetails or exact room
    const pubView = await itemService.getItemForActor(created.id, null);
    expect(pubView.visibility).toBe("PUBLIC");
    const serialized = JSON.stringify(pubView);
    expect(serialized).not.toContain("SECRET-SERIAL-8842");
    expect(serialized).not.toContain("Golden Gate Bridge");
    expect(serialized).not.toContain("Science Hall Room 204");
  });

  it("allows manual campus location entry when address is not in dropdown list", async () => {
    const student = await UserModel.create({
      email: "manual-loc@lpu.in",
      name: "Student Manual",
      passwordHash: "hash",
      role: "MEMBER",
    });
    const admin = await UserModel.create({
      email: "admin-loc@lpu.in",
      name: "Admin Loc",
      passwordHash: "hash",
      role: "ADMIN",
    });
    const cat = await taxonomyService.createCategory(
      {
        name: "Bags",
        slug: "bags-manual-p3",
        defaultAgeingNotifyDays: 30,
        defaultAgeingDisposeDays: 60,
        sensitiveTerms: [],
        active: true,
      },
      admin._id.toString(),
    );

    const missingLoc = createItemSchema.safeParse({
      type: "LOST",
      title: "Grey Laptop Sleeve",
      description: "Lost near campus bus bay parking lot",
      categoryId: cat._id.toString(),
      locationId: "__OTHER__",
      occurredAt: new Date(),
    });
    expect(missingLoc.success).toBe(false);

    const manualValid = createItemSchema.parse({
      type: "LOST",
      title: "Grey Laptop Sleeve",
      description: "Lost near campus bus bay parking lot",
      categoryId: cat._id.toString(),
      locationId: "__OTHER__",
      customLocation: "Block 55 Tea Stall",
      occurredAt: new Date(),
    });

    const created = await itemService.createReport(manualValid, {
      id: student._id.toString(),
      email: student.email,
      name: student.name,
      role: "MEMBER",
      tokenVersion: 0,
      forcePasswordReset: false,
      locale: "en",
    });

    expect(created.locationName).toBe("Block 55 Tea Stall");
    expect(created.generalArea).toBe("Block 55 Tea Stall");

    const pub = await itemService.getPublicItemById(created.id);
    expect(pub.generalArea).toBe("Block 55 Tea Stall");
    expect(pub.zone).toBe("Manual Entry");
  });
});
