import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import sharp from "sharp";
import { PUBLIC_VISIBLE_ITEM_STATUSES } from "@/lib/constants";
import { GET as getPublicMap } from "@/app/api/public/map/route";
import { GET as getPublicItemRoute } from "@/app/api/public/items/[id]/route";
import { ItemModel, UserModel } from "@/server/models";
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

  it("exposes only REPORTED/IN_CUSTODY/MATCHED/AGEING publicly and hides CLAIMED/RETURNED/DISPOSED/ELIGIBLE_FOR_DISPOSAL across board, map, search, pagination, and detail APIs", async () => {
    const admin = await UserModel.create({
      email: "admin-vis-p8@campus.edu",
      name: "Admin Vis",
      passwordHash: await hashPassword("AdminPass123!"),
      role: "ADMIN",
    });
    const security = await UserModel.create({
      email: "sec-vis-p8@campus.edu",
      name: "Security Vis",
      passwordHash: await hashPassword("SecPass123!"),
      role: "SECURITY",
    });
    const owner = await UserModel.create({
      email: "owner-vis-p8@campus.edu",
      name: "Owner Vis",
      passwordHash: await hashPassword("OwnerPass123!"),
      role: "MEMBER",
    });
    const otherUser = await UserModel.create({
      email: "other-vis-p8@campus.edu",
      name: "Other Vis",
      passwordHash: await hashPassword("OtherPass123!"),
      role: "MEMBER",
    });

    const cat = await taxonomyService.createCategory(
      {
        name: "VisibilityCat",
        slug: "visibility-cat-p8",
        defaultAgeingNotifyDays: 30,
        defaultAgeingDisposeDays: 60,
        sensitiveTerms: [],
        active: true,
      },
      admin._id.toString(),
    );
    const loc = await taxonomyService.createLocation(
      {
        name: "Visibility Hall",
        code: "VIS-HALL",
        building: "Main",
        zone: "Visibility Zone",
        publicAreaLabel: "Visibility Zone — Main",
        lat: 31.255,
        lng: 75.705,
        active: true,
      },
      admin._id.toString(),
    );

    const png = await sharp({
      create: { width: 32, height: 32, channels: 3, background: { r: 40, g: 80, b: 120 } },
    })
      .png()
      .toBuffer();
    const img = await processAndStoreItemImage(png, "image/png");

    const ownerActor = {
      id: owner._id.toString(),
      email: owner.email,
      name: owner.name,
      role: "MEMBER" as const,
      tokenVersion: 0,
      forcePasswordReset: false,
      locale: "en" as const,
    };
    const otherActor = {
      id: otherUser._id.toString(),
      email: otherUser.email,
      name: otherUser.name,
      role: "MEMBER" as const,
      tokenVersion: 0,
      forcePasswordReset: false,
      locale: "en" as const,
    };
    const securityActor = {
      id: security._id.toString(),
      email: security.email,
      name: security.name,
      role: "SECURITY" as const,
      tokenVersion: 0,
      forcePasswordReset: false,
      locale: "en" as const,
    };
    const adminActor = {
      id: admin._id.toString(),
      email: admin.email,
      name: admin.name,
      role: "ADMIN" as const,
      tokenVersion: 0,
      forcePasswordReset: false,
      locale: "en" as const,
    };

    const allowedStatuses = [...PUBLIC_VISIBLE_ITEM_STATUSES];
    const restrictedStatuses = [
      "CLAIMED",
      "RETURNED",
      "DISPOSED",
      "ELIGIBLE_FOR_DISPOSAL",
    ] as const;
    const itemsByStatus = new Map<string, string>();

    for (const status of [...allowedStatuses, ...restrictedStatuses]) {
      const created = await itemService.createReport(
        {
          type: "FOUND",
          title: `VisToken-${status} Jacket`,
          description: `Public visibility test item in status ${status}`,
          categoryId: cat._id.toString(),
          locationId: loc._id.toString(),
          occurredAt: new Date(),
          images: [img],
          attributes: { color: "Black", brand: "NorthFace" },
          privateDetails: { serialNumber: `SN-${status}` },
          verificationQuestions: [
            { prompt: "Color?", expectedAnswer: "Black", tolerance: "FUZZY" },
            { prompt: "Brand?", expectedAnswer: "NorthFace", tolerance: "FUZZY" },
          ],
        },
        ownerActor,
      );
      await ItemModel.updateOne({ _id: created.id }, { $set: { status } });
      itemsByStatus.set(status, created.id);
    }

    const boardRes = await publicBoardService.listPublicBoard({ q: "VisToken-", limit: 20 });
    expect(boardRes.items.map((i) => i.status).sort()).toEqual([...allowedStatuses].sort());

    for (const restricted of restrictedStatuses) {
      const searchRestricted = await publicBoardService.listPublicBoard({
        q: `VisToken-${restricted}`,
        limit: 10,
      });
      expect(searchRestricted.items.length).toBe(0);
    }

    const page1 = await publicBoardService.listPublicBoard({ q: "VisToken-", limit: 2 });
    expect(page1.items.length).toBe(2);
    expect(page1.hasMore).toBe(true);
    const page2 = await publicBoardService.listPublicBoard({
      q: "VisToken-",
      limit: 10,
      cursor: page1.nextCursor!,
    });
    expect(page2.items.length).toBe(2);
    expect(page2.hasMore).toBe(false);
    const paginatedStatuses = [...page1.items, ...page2.items].map((i) => i.status);
    for (const restricted of restrictedStatuses) {
      expect(paginatedStatuses).not.toContain(restricted);
    }

    const mapRes = await getPublicMap(new NextRequest("http://localhost/api/public/map"));
    const mapJson = (await mapRes.json()) as {
      hotspots: Array<{ zone: string; count: number }>;
    };
    const visHotspot = mapJson.hotspots.find((h) => h.zone === "Visibility Zone");
    expect(visHotspot?.count).toBe(4);

    for (const status of allowedStatuses) {
      const id = itemsByStatus.get(status)!;
      const pubRes = await getPublicItemRoute(
        new NextRequest(`http://localhost/api/public/items/${id}`),
        { params: { id } },
      );
      expect(pubRes.status).toBe(200);
      const actorPub = await itemService.getItemForActor(id, null);
      expect(actorPub.visibility).toBe("PUBLIC");
    }

    for (const restricted of restrictedStatuses) {
      const id = itemsByStatus.get(restricted)!;
      const pubRes = await getPublicItemRoute(
        new NextRequest(`http://localhost/api/public/items/${id}`),
        { params: { id } },
      );
      expect(pubRes.status).toBe(404);
      await expect(itemService.getPublicItemById(id)).rejects.toThrow(/not found/i);
      await expect(itemService.getItemForActor(id, null)).rejects.toThrow(/not found/i);
      await expect(itemService.getItemForActor(id, otherActor)).rejects.toThrow(/not found/i);

      const ownerView = await itemService.getItemForActor(id, ownerActor);
      expect(ownerView.visibility).toBe("REPORTER");
      const secView = await itemService.getItemForActor(id, securityActor);
      expect(secView.visibility).toBe("SECURITY");
      const adminView = await itemService.getItemForActor(id, adminActor);
      expect(adminView.visibility).toBe("SECURITY");
    }
  });
});
