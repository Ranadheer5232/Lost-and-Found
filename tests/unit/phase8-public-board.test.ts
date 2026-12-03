import { describe, it, expect } from "vitest";
import sharp from "sharp";
import { UserModel } from "@/server/models";
import { hashPassword } from "@/server/security/password";
import { taxonomyService } from "@/server/services/taxonomyService";
import { processAndStoreItemImage } from "@/server/services/imageService";
import { itemService } from "@/server/services/itemService";
import { publicBoardService } from "@/server/services/publicBoardService";

describe("Phase 8: Public Redacted Board & Pagination", () => {
  it("lists found items with blurred variants, redacted terms, generalized area, and zero private leakage", async () => {
    const admin = await UserModel.create({
      email: "admin-p8@campus.edu",
      name: "Admin P8",
      passwordHash: await hashPassword("AdminPass123!"),
      role: "ADMIN",
    });
    const reporter = await UserModel.create({
      email: "reporter-secret@campus.edu",
      name: "Secret Reporter Name",
      passwordHash: await hashPassword("UserPass123!"),
      role: "MEMBER",
    });

    const cat = await taxonomyService.createCategory(
      {
        name: "Tablets",
        slug: "tablets-p8",
        defaultAgeingNotifyDays: 30,
        defaultAgeingDisposeDays: 60,
        sensitiveTerms: ["AppleCare"],
        active: true,
      },
      admin._id.toString(),
    );
    const loc = await taxonomyService.createLocation(
      {
        name: "Engineering Room 404B",
        code: "ENG-404B",
        building: "Engineering",
        zone: "East Campus",
        publicAreaLabel: "East Campus — Engineering Zone",
        active: true,
      },
      admin._id.toString(),
    );

    const png = await sharp({
      create: { width: 40, height: 40, channels: 3, background: { r: 100, g: 100, b: 100 } },
    })
      .png()
      .toBuffer();
    const img = await processAndStoreItemImage(png, "image/png");

    await itemService.createReport(
      {
        type: "FOUND",
        title: "Space Gray iPad Air",
        description: "Found tablet with AppleCare card and serial SN1234567 inside sleeve",
        categoryId: cat._id.toString(),
        locationId: loc._id.toString(),
        occurredAt: new Date(),
        images: [img],
        attributes: { color: "Gray", brand: "Apple" },
        privateDetails: { serialNumber: "PRIV-IPAD-991", wallpaper: "Dog photo" },
        verificationQuestions: [
          { prompt: "What pet is on wallpaper?", expectedAnswer: "Dog", tolerance: "FUZZY" },
          { prompt: "What case color?", expectedAnswer: "Green", tolerance: "FUZZY" },
        ],
      },
      {
        id: reporter._id.toString(),
        email: reporter.email,
        name: reporter.name,
        role: "MEMBER",
        tokenVersion: 0,
        forcePasswordReset: false,
        locale: "en",
      },
    );

    const board = await publicBoardService.listPublicBoard({ q: "iPad", limit: 10 });
    expect(board.items.length).toBe(1);
    const item = board.items[0]!;
    expect(item.generalArea).toBe("East Campus — Engineering Zone");
    expect(item.blurredImageUrls[0]).toContain("/api/files/blurred/");
    expect(item.redactedDescription).toContain("[REDACTED]");
    expect(item.redactedDescription).toContain("[REDACTED_ID]");

    const serialized = JSON.stringify(board);
    expect(serialized).not.toContain("PRIV-IPAD-991");
    expect(serialized).not.toContain("Dog photo");
    expect(serialized).not.toContain("Engineering Room 404B");
    expect(serialized).not.toContain("reporter-secret@campus.edu");
    expect(serialized).not.toContain("Secret Reporter Name");
    expect(serialized).not.toContain("orig/");
  });
});
