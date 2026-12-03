import { describe, it, expect, beforeEach } from "vitest";
import { itemService } from "@/server/services/itemService";
import { matchingService } from "@/server/services/matchingService";
import { taxonomyService } from "@/server/services/taxonomyService";
import { UserModel, NotificationModel } from "@/server/models";
import { hashPassword } from "@/server/security/password";
import {
  computeLocationScore,
  computeTimeScore,
  LexicalMatchingStrategy,
} from "@/server/matching/strategy";

describe("Phase 4: Automated Matching Engine", () => {
  beforeEach(() => {
    // matchingService registers its onItemCreated hook on import
    expect(matchingService).toBeDefined();
  });

  it("scores location proximity in strict order: exact > building > zone > other", async () => {
    const admin = await UserModel.create({
      email: "admin-p4@campus.edu",
      name: "Admin",
      passwordHash: await hashPassword("AdminPass123!"),
      role: "ADMIN",
    });

    const loc1 = await taxonomyService.createLocation(
      {
        name: "Library 2nd Floor",
        code: "LIB-2",
        building: "Main Library",
        zone: "Central Quad",
        publicAreaLabel: "Central Quad — Library",
        active: true,
      },
      admin._id.toString(),
    );
    const locSameBldg = await taxonomyService.createLocation(
      {
        name: "Library Cafe",
        code: "LIB-CAFE",
        building: "Main Library",
        zone: "Central Quad",
        publicAreaLabel: "Central Quad — Library",
        active: true,
      },
      admin._id.toString(),
    );
    const locSameZone = await taxonomyService.createLocation(
      {
        name: "Student Union",
        code: "UNION-1",
        building: "Union Hall",
        zone: "Central Quad",
        publicAreaLabel: "Central Quad — Union",
        active: true,
      },
      admin._id.toString(),
    );
    const locOther = await taxonomyService.createLocation(
      {
        name: "Athletic Center",
        code: "GYM-1",
        building: "Gymnasium",
        zone: "South Field",
        publicAreaLabel: "South Field",
        active: true,
      },
      admin._id.toString(),
    );

    const exact = computeLocationScore(loc1, loc1).pts;
    const building = computeLocationScore(loc1, locSameBldg).pts;
    const zone = computeLocationScore(loc1, locSameZone).pts;
    const none = computeLocationScore(loc1, locOther).pts;

    expect(exact).toBeGreaterThan(building);
    expect(building).toBeGreaterThan(zone);
    expect(zone).toBeGreaterThan(none);

    const now = new Date();
    const soon = new Date(now.getTime() + 2 * 3600 * 1000);
    const later = new Date(now.getTime() + 15 * 24 * 3600 * 1000);
    const before = new Date(now.getTime() - 48 * 3600 * 1000);

    expect(computeTimeScore(now, soon).pts).toBeGreaterThan(computeTimeScore(now, later).pts);
    expect(computeTimeScore(now, before).pts).toBe(0);
    expect(LexicalMatchingStrategy).toBeDefined();
  });

  it("creates match suggestions on opposite report and never exposes private details", async () => {
    const admin = await UserModel.create({
      email: "admin-p4b@campus.edu",
      name: "Admin",
      passwordHash: await hashPassword("AdminPass123!"),
      role: "ADMIN",
    });
    const loser = await UserModel.create({
      email: "loser-p4@campus.edu",
      name: "Loser",
      passwordHash: await hashPassword("UserPass123!"),
      role: "MEMBER",
    });
    const finder = await UserModel.create({
      email: "finder-p4@campus.edu",
      name: "Finder",
      passwordHash: await hashPassword("UserPass123!"),
      role: "MEMBER",
    });

    const cat = await taxonomyService.createCategory(
      {
        name: "Backpacks",
        slug: "backpacks-p4",
        defaultAgeingNotifyDays: 30,
        defaultAgeingDisposeDays: 60,
        sensitiveTerms: [],
        active: true,
      },
      admin._id.toString(),
    );
    const loc = await taxonomyService.createLocation(
      {
        name: "Engineering Lobby",
        code: "ENG-1",
        building: "Engineering Hall",
        zone: "East Campus",
        publicAreaLabel: "East Campus — Engineering",
        active: true,
      },
      admin._id.toString(),
    );

    const lostTime = new Date(Date.now() - 3600 * 1000);
    const foundTime = new Date();

    const loserActor = {
      id: loser._id.toString(),
      email: loser.email,
      name: loser.name,
      role: "MEMBER" as const,
      tokenVersion: 0,
      forcePasswordReset: false,
      locale: "en" as const,
    };
    const finderActor = {
      id: finder._id.toString(),
      email: finder.email,
      name: finder.name,
      role: "MEMBER" as const,
      tokenVersion: 0,
      forcePasswordReset: false,
      locale: "en" as const,
    };

    await itemService.createReport(
      {
        type: "LOST",
        title: "Navy Blue North Face Backpack",
        description: "Lost navy blue North Face backpack near Engineering Lobby",
        categoryId: cat._id.toString(),
        locationId: loc._id.toString(),
        occurredAt: lostTime,
        images: [],
        attributes: { color: "Navy", brand: "North Face" },
      },
      loserActor,
    );

    await itemService.createReport(
      {
        type: "FOUND",
        title: "Navy North Face Backpack",
        description: "Found navy North Face backpack at Engineering entrance",
        categoryId: cat._id.toString(),
        locationId: loc._id.toString(),
        occurredAt: foundTime,
        images: [],
        attributes: { color: "Navy", brand: "North Face" },
        privateDetails: {
          contents: "SECRET_NOTEBOOK_XYZ",
          exactSpot: "Behind Vending Machine 2",
        },
        verificationQuestions: [
          { prompt: "What notebook is inside?", expectedAnswer: "Calculus", tolerance: "FUZZY" },
          { prompt: "What keychain is attached?", expectedAnswer: "Red carabiner", tolerance: "FUZZY" },
        ],
      },
      finderActor,
    );

    const matches = await matchingService.getMatchesForActor(loserActor);
    expect(matches.length).toBe(1);
    expect(matches[0]!.score).toBeGreaterThanOrEqual(70);

    const serialized = JSON.stringify(matches);
    expect(serialized).not.toContain("SECRET_NOTEBOOK_XYZ");
    expect(serialized).not.toContain("Behind Vending Machine 2");
    expect(serialized).not.toContain("Red carabiner");

    const notifs = await NotificationModel.find({ userId: loser._id });
    expect(notifs.length).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(notifs)).not.toContain("SECRET_NOTEBOOK_XYZ");
  });
});
