import { describe, it, expect } from "vitest";
import { UserModel } from "@/server/models";
import { hashPassword } from "@/server/security/password";
import { taxonomyService } from "@/server/services/taxonomyService";
import { itemService } from "@/server/services/itemService";
import { adminService, escapeCsvCell } from "@/server/services/adminService";

describe("Phase 9: Admin Analytics, CSV Safety & Feature Flags", () => {
  it("computes dashboard KPIs, escapes CSV formula injection, and updates feature flags", async () => {
    expect(escapeCsvCell("=CMD('calc')")).toBe(`"'=CMD('calc')"`);
    expect(escapeCsvCell('+1+1')).toBe(`"'+1+1"`);
    expect(escapeCsvCell('Normal "Text"')).toBe(`"Normal ""Text"""`);

    const admin = await UserModel.create({
      email: "admin-p9@campus.edu",
      name: "Admin P9",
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
        name: "Books",
        slug: "books-p9",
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
        code: "LIB-P9",
        building: "Library",
        zone: "Central Quad",
        publicAreaLabel: "Central Quad",
        active: true,
      },
      adminActor.id,
    );

    await itemService.createReport(
      {
        type: "FOUND",
        title: "=HYPERLINK(\"http://evil\") Calculus Book",
        description: "Found calculus textbook near library reading room",
        categoryId: cat._id.toString(),
        locationId: loc._id.toString(),
        occurredAt: new Date(),
        images: [],
        attributes: { color: "Blue" },
        privateDetails: { notes: "Owner name written inside" },
        verificationQuestions: [
          { prompt: "What name is inside?", expectedAnswer: "Jordan", tolerance: "EXACT" },
          { prompt: "What edition?", expectedAnswer: "4th", tolerance: "FUZZY" },
        ],
      },
      adminActor,
    );

    const analytics = await adminService.getDashboardAnalytics();
    expect(analytics.kpis.totalReported).toBe(1);
    expect(analytics.kpis.unclaimedCount).toBe(1);
    expect(analytics.charts.byCategory[0]?.name).toBe("Books");

    // Date-only inclusive filtering (same-day `from` and `to` must include items created today)
    const todayYmd = new Date().toISOString().slice(0, 10);
    const sameDay = await adminService.getDashboardAnalytics({ from: todayYmd, to: todayYmd });
    expect(sameDay.kpis.totalReported).toBe(1);

    // Non-overlapping past window returns 0 cleanly
    const pastWindow = await adminService.getDashboardAnalytics({
      from: "2020-01-01",
      to: "2020-01-02",
    });
    expect(pastWindow.kpis.totalReported).toBe(0);

    const csv = await adminService.generateItemsCsv({ from: todayYmd, to: todayYmd });
    expect(csv).toContain(`"'=HYPERLINK`);

    await adminService.upsertFeatureFlag("matchingStrategy", "hybrid", "Test flag", adminActor.id);
    const sys = await adminService.getSystemOverview();
    expect(sys.flags.some((f) => f.key === "matchingStrategy" && f.value === "hybrid")).toBe(true);
  });
});
