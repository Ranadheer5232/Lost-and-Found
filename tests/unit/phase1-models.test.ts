import { describe, it, expect } from "vitest";
import mongoose from "mongoose";
import {
  UserModel,
  CategoryModel,
  CampusLocationModel,
  ItemModel,
  ItemPrivateDetailsModel,
  MatchModel,
  ClaimModel,
  CustodyEventModel,
  AgeingPolicyModel,
} from "@/server/models";
import { GET as healthGet } from "@/app/api/health/route";
import { GET as readyGet } from "@/app/api/ready/route";

describe("Phase 1: Mongoose models, indexes, and health endpoints", () => {
  it("registers all core Mongoose models", () => {
    expect(UserModel.modelName).toBe("User");
    expect(CategoryModel.modelName).toBe("Category");
    expect(CampusLocationModel.modelName).toBe("CampusLocation");
    expect(ItemModel.modelName).toBe("Item");
    expect(ItemPrivateDetailsModel.modelName).toBe("ItemPrivateDetails");
    expect(MatchModel.modelName).toBe("Match");
    expect(ClaimModel.modelName).toBe("Claim");
    expect(CustodyEventModel.modelName).toBe("CustodyEvent");
    expect(AgeingPolicyModel.modelName).toBe("AgeingPolicy");
  });

  it("enforces unique email on User and default version on Item and Claim", async () => {
    const user = await UserModel.create({
      email: "student@campus.edu",
      name: "Test Student",
      passwordHash: "hashed",
      role: "MEMBER",
    });
    expect(user.tokenVersion).toBe(0);

    await expect(
      UserModel.create({
        email: "student@campus.edu",
        name: "Duplicate",
        passwordHash: "hashed",
        role: "MEMBER",
      }),
    ).rejects.toThrow();

    const category = await CategoryModel.create({
      name: "Electronics",
      slug: "electronics",
    });
    const location = await CampusLocationModel.create({
      name: "Main Library Desk",
      code: "LIB-1",
      building: "Main Library",
      zone: "Central Quad",
      publicAreaLabel: "Central Quad — Library Area",
    });
    const item = await ItemModel.create({
      type: "FOUND",
      title: "Silver Laptop",
      description: "Found near reading room",
      redactedDescription: "Found near reading room",
      categoryId: category._id,
      locationId: location._id,
      generalArea: location.publicAreaLabel,
      occurredAt: new Date(),
      reportedById: user._id,
      qrCodeToken: new mongoose.Types.ObjectId().toHexString(),
    });
    expect(item.version).toBe(1);
    expect(item.status).toBe("REPORTED");

    const claim = await ClaimModel.create({
      itemId: item._id,
      claimantId: user._id,
    });
    expect(claim.version).toBe(1);
    expect(claim.status).toBe("SUBMITTED");
  });

  it("responds ok on /api/health and ready on /api/ready", async () => {
    const healthRes = await healthGet();
    expect(healthRes.status).toBe(200);
    const healthJson = await healthRes.json();
    expect(healthJson.status).toBe("ok");

    const readyRes = await readyGet();
    expect(readyRes.status).toBe(200);
    const readyJson = await readyRes.json();
    expect(readyJson.status).toBe("ready");
    expect(readyJson.checks.mongo.ok).toBe(true);
  });
});
