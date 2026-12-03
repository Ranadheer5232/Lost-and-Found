import { describe, it, expect } from "vitest";
import QRCode from "qrcode";
import { notificationBus } from "@/server/providers/notification";
import { UserModel } from "@/server/models";
import { hashPassword } from "@/server/security/password";
import { taxonomyService } from "@/server/services/taxonomyService";
import { itemService } from "@/server/services/itemService";
import { GET as mapGet } from "@/app/api/public/map/route";
import { NextRequest } from "next/server";

describe("Phase 11: Real-Time SSE Bus, QR Tags & Generalized Campus Hotspot Map", () => {
  it("emits real-time notification events on the SSE bus", () => {
    const received: unknown[] = [];
    const listener = (payload: unknown) => received.push(payload);
    notificationBus.on("user:u-sse-1", listener);
    notificationBus.emit("user:u-sse-1", { title: "Match found", type: "MATCH_FOUND" });
    notificationBus.off("user:u-sse-1", listener);
    expect(received.length).toBe(1);
  });

  it("generates valid QR codes and generalizes campus map coordinates", async () => {
    const qrDataUrl = await QRCode.toDataURL("http://localhost:3000/scan/test-token");
    expect(qrDataUrl.startsWith("data:image/png;base64,")).toBe(true);

    const admin = await UserModel.create({
      email: "admin-p11@campus.edu",
      name: "Admin P11",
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

    const cat = await taxonomyService.createCategory(
      {
        name: "Audio",
        slug: "audio-p11",
        defaultAgeingNotifyDays: 30,
        defaultAgeingDisposeDays: 60,
        sensitiveTerms: [],
        active: true,
      },
      adminActor.id,
    );
    const loc = await taxonomyService.createLocation(
      {
        name: "Secret Exact Desk 99",
        code: "DESK-99",
        building: "Library",
        zone: "Central Quad",
        publicAreaLabel: "Central Quad",
        lat: 37.4275812,
        lng: -122.1697421,
        active: true,
      },
      adminActor.id,
    );

    await itemService.createReport(
      {
        type: "FOUND",
        title: "AirPods Case",
        description: "Found white AirPods charging case",
        categoryId: cat._id.toString(),
        locationId: loc._id.toString(),
        occurredAt: new Date(),
        images: [],
        attributes: { color: "White" },
        privateDetails: { serialNumber: "AIR-991" },
        verificationQuestions: [
          { prompt: "What sticker?", expectedAnswer: "Star", tolerance: "FUZZY" },
          { prompt: "Generation?", expectedAnswer: "Pro 2", tolerance: "FUZZY" },
        ],
      },
      adminActor,
    );

    const res = await mapGet(new NextRequest("http://localhost:3000/api/public/map"));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.hotspots[0].zone).toBe("Central Quad");
    expect(json.hotspots[0].count).toBe(1);
    // Coordinates generalized to 3 decimals
    expect(json.hotspots[0].lat).toBe(37.428);
    expect(JSON.stringify(json)).not.toContain("Secret Exact Desk 99");
  });
});
