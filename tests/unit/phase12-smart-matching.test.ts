import { describe, it, expect } from "vitest";
import sharp from "sharp";
import { FeatureFlagModel, MatchModel, UserModel } from "@/server/models";
import { hashPassword } from "@/server/security/password";
import { taxonomyService } from "@/server/services/taxonomyService";
import { itemService } from "@/server/services/itemService";
import { matchingService } from "@/server/services/matchingService";
import { processAndStoreItemImage } from "@/server/services/imageService";
import { computeLocalSemanticVector, cosineSimilarity } from "@/server/matching/embeddings";

describe("Phase 12: Smart Hybrid Matching (Semantic + pHash)", () => {
  it("computes meaningful local semantic similarity across synonyms", () => {
    const v1 = computeLocalSemanticVector("black leather rucksack");
    const v2 = computeLocalSemanticVector("dark backpack bag");
    const v3 = computeLocalSemanticVector("silver wristwatch");
    expect(cosineSimilarity(v1, v2)).toBeGreaterThan(cosineSimilarity(v1, v3));
  });

  it("uses HybridMatchingStrategy when feature flag is set and includes semantic + pHash breakdown", async () => {
    const admin = await UserModel.create({
      email: "admin-p12@campus.edu",
      name: "Admin P12",
      passwordHash: await hashPassword("AdminPass123!"),
      role: "ADMIN",
    });
    const adminActor = {
      id: admin._id.toString(),
      email: admin.email,
      name: admin.name,
      role: "ADMIN" as const,
      tokenVersion: 0,
      forcePasswordReset: false,
      locale: "en" as const,
    };

    await FeatureFlagModel.create({ key: "matchingStrategy", value: "hybrid" });

    const cat = await taxonomyService.createCategory(
      {
        name: "Electronics",
        slug: "electronics-p12",
        defaultAgeingNotifyDays: 30,
        defaultAgeingDisposeDays: 60,
        sensitiveTerms: [],
        active: true,
      },
      adminActor.id,
    );
    const loc = await taxonomyService.createLocation(
      {
        name: "Library Desk",
        code: "LIB-P12",
        building: "Library",
        zone: "Central Quad",
        publicAreaLabel: "Central Quad",
        active: true,
      },
      adminActor.id,
    );

    // Create two visually identical images for pHash similarity
    const png = await sharp({
      create: { width: 80, height: 80, channels: 3, background: { r: 20, g: 80, b: 180 } },
    })
      .png()
      .toBuffer();
    const img1 = await processAndStoreItemImage(png, "image/png");
    const img2 = await processAndStoreItemImage(png, "image/png");

    await itemService.createReport(
      {
        type: "LOST",
        title: "Wireless earbuds in charging case",
        description: "Lost white bluetooth headphones near library",
        categoryId: cat._id.toString(),
        locationId: loc._id.toString(),
        occurredAt: new Date(Date.now() - 3600 * 1000),
        images: [img1],
        attributes: { color: "White", brand: "Apple" },
      },
      adminActor,
    );

    const found = await itemService.createReport(
      {
        type: "FOUND",
        title: "Apple AirPods audio headset",
        description: "Found white audio headset near library desk",
        categoryId: cat._id.toString(),
        locationId: loc._id.toString(),
        occurredAt: new Date(),
        images: [img2],
        attributes: { color: "White", brand: "Apple" },
        privateDetails: { serialNumber: "AP-881" },
        verificationQuestions: [
          { prompt: "Sticker?", expectedAnswer: "Star", tolerance: "FUZZY" },
          { prompt: "Name on Bluetooth?", expectedAnswer: "Alex Pods", tolerance: "FUZZY" },
        ],
      },
      adminActor,
    );

    await matchingService.evaluateMatchesForItem(found.id);
    const match = await MatchModel.findOne({ foundItemId: found.id });
    expect(match).toBeTruthy();
    expect(match?.strategy).toBe("hybrid");
    expect(match?.breakdown.semantic).toBeGreaterThan(0);
    expect(match?.breakdown.imagePHash).toBe(10);
  });
});
