import mongoose from "mongoose";
import {
  AuditLogModel,
  FeatureFlagModel,
  ItemModel,
  JobRunModel,
  MatchModel,
  UserModel,
  VerificationAttemptModel,
} from "@/server/models";
import { NotFoundError } from "@/server/policies/errors";
import { taxonomyRepository } from "@/server/repositories/taxonomyRepository";
import { recordAuditLog } from "./auditService";
import type { UserRole } from "@/lib/constants";
import { buildDateRangeFilter } from "@/lib/utils";

export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  // Prevent CSV spreadsheet formula injection (=, +, -, @, tab, CR)
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  const escaped = safe.replace(/"/g, '""');
  return `"${escaped}"`;
}

export const adminService = {
  async getDashboardAnalytics(filters?: { from?: string; to?: string; categoryId?: string }) {
    const itemMatch: Record<string, unknown> = {};
    const dateRange = buildDateRangeFilter(filters?.from, filters?.to);
    if (dateRange) {
      itemMatch.$or = [{ createdAt: dateRange }, { occurredAt: dateRange }];
    }
    if (filters?.categoryId && mongoose.isValidObjectId(filters.categoryId)) {
      itemMatch.categoryId = new mongoose.Types.ObjectId(filters.categoryId);
    }

    const [items, matches, attempts, categories, locations] = await Promise.all([
      ItemModel.find(itemMatch).sort({ createdAt: -1, _id: -1 }).lean(),
      MatchModel.find({}).select("lostItemId foundItemId").lean(),
      VerificationAttemptModel.find({}).select("outcome").lean(),
      taxonomyRepository.listCategories(false),
      taxonomyRepository.listLocations(false),
    ]);

    const catMap = new Map(categories.map((c) => [String(c._id), c.name]));
    const locMap = new Map(locations.map((l) => [String(l._id), l]));

    const totalReported = items.length;
    const foundItems = items.filter((i) => i.type === "FOUND");
    const returnedFound = foundItems.filter((i) => i.status === "RETURNED");
    const unclaimedStatuses = new Set([
      "REPORTED",
      "IN_CUSTODY",
      "MATCHED",
      "AGEING",
      "ELIGIBLE_FOR_DISPOSAL",
    ]);
    const unclaimedCount = foundItems.filter((i) => unclaimedStatuses.has(i.status)).length;

    const matchedIds = new Set<string>();
    matches.forEach((m) => {
      matchedIds.add(String(m.lostItemId));
      matchedIds.add(String(m.foundItemId));
    });
    const matchedItemsCount = items.filter((i) => matchedIds.has(String(i._id))).length;

    const matchRatePercent =
      totalReported === 0 ? 0 : Math.round((matchedItemsCount / totalReported) * 1000) / 10;
    const returnRatePercent =
      foundItems.length === 0
        ? 0
        : Math.round((returnedFound.length / foundItems.length) * 1000) / 10;

    const returnDurationsHours = returnedFound
      .filter((i) => i.returnedAt)
      .map(
        (i) =>
          (new Date(i.returnedAt!).getTime() - new Date(i.createdAt).getTime()) /
          (1000 * 60 * 60),
      );
    const avgTimeToReturnHours =
      returnDurationsHours.length === 0
        ? 0
        : Math.round(
            (returnDurationsHours.reduce((a, b) => a + b, 0) / returnDurationsHours.length) * 10,
          ) / 10;

    const failedAttempts = attempts.filter((a) => a.outcome === "FAILED").length;
    const failedVerificationRatePercent =
      attempts.length === 0 ? 0 : Math.round((failedAttempts / attempts.length) * 1000) / 10;

    const byCategoryMap = new Map<string, number>();
    const byLocationMap = new Map<string, number>();
    const trendMap = new Map<string, { date: string; lost: number; found: number; returned: number }>();

    for (const item of items) {
      const catName = catMap.get(String(item.categoryId)) ?? "Other";
      byCategoryMap.set(catName, (byCategoryMap.get(catName) ?? 0) + 1);

      const loc = item.locationId ? locMap.get(String(item.locationId)) : undefined;
      const locLabel = loc ? loc.zone : item.generalArea;
      byLocationMap.set(locLabel, (byLocationMap.get(locLabel) ?? 0) + 1);

      const day = new Date(item.createdAt).toISOString().slice(0, 10);
      const entry = trendMap.get(day) ?? { date: day, lost: 0, found: 0, returned: 0 };
      if (item.type === "LOST") entry.lost++;
      else entry.found++;
      if (item.status === "RETURNED") entry.returned++;
      trendMap.set(day, entry);
    }

    return {
      kpis: {
        totalReported,
        matchRatePercent,
        returnRatePercent,
        avgTimeToReturnHours,
        unclaimedCount,
        failedVerificationRatePercent,
      },
      charts: {
        byCategory: Array.from(byCategoryMap.entries()).map(([name, count]) => ({ name, count })),
        byLocation: Array.from(byLocationMap.entries()).map(([name, count]) => ({ name, count })),
        trendOverTime: Array.from(trendMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
      },
      recentItems: items.slice(0, 50).map((i) => ({
        id: String(i._id),
        type: i.type,
        status: i.status,
        title: i.title,
        category: catMap.get(String(i.categoryId)) ?? "Other",
        zone: (i.locationId ? locMap.get(String(i.locationId))?.zone : undefined) ?? i.generalArea,
        createdAt: i.createdAt,
      })),
    };
  },

  async generateItemsCsv(filters?: { from?: string; to?: string }) {
    const itemMatch: Record<string, unknown> = {};
    const dateRange = buildDateRangeFilter(filters?.from, filters?.to);
    if (dateRange) {
      itemMatch.$or = [{ createdAt: dateRange }, { occurredAt: dateRange }];
    }
    const [items, categories, locations] = await Promise.all([
      ItemModel.find(itemMatch).sort({ createdAt: -1 }).limit(1000).lean(),
      taxonomyRepository.listCategories(false),
      taxonomyRepository.listLocations(false),
    ]);
    const catMap = new Map(categories.map((c) => [String(c._id), c.name]));
    const locMap = new Map(locations.map((l) => [String(l._id), l.name]));

    const header = ["ID", "Type", "Status", "Title", "Category", "Location", "OccurredAt", "CreatedAt"];
    const lines = [header.map(escapeCsvCell).join(",")];
    for (const item of items) {
      lines.push(
        [
          String(item._id),
          item.type,
          item.status,
          item.title,
          catMap.get(String(item.categoryId)) ?? "",
          (item.locationId ? locMap.get(String(item.locationId)) : undefined) ??
            item.customLocation ??
            item.generalArea,
          new Date(item.occurredAt).toISOString(),
          new Date(item.createdAt).toISOString(),
        ]
          .map(escapeCsvCell)
          .join(","),
      );
    }
    return lines.join("\n");
  },

  async listUsers() {
    return UserModel.find({})
      .select("email name role campusId department active forcePasswordReset emailVerifiedAt createdAt")
      .sort({ createdAt: -1 })
      .lean();
  },

  async updateUser(
    targetUserId: string,
    update: { role?: UserRole; active?: boolean; forcePasswordReset?: boolean },
    adminId: string,
    requestId?: string,
  ) {
    // Bump tokenVersion on privilege/active changes so existing sessions refresh/invalidate
    const updated = await UserModel.findByIdAndUpdate(
      targetUserId,
      { $set: update, $inc: { tokenVersion: 1 } },
      { new: true },
    ).select("email name role active forcePasswordReset tokenVersion");
    if (!updated) throw new NotFoundError("User");

    await recordAuditLog({
      actorId: adminId,
      actorRole: "ADMIN",
      action: "ADMIN_USER_UPDATED",
      targetType: "User",
      targetId: targetUserId,
      requestId,
      metadata: update as Record<string, unknown>,
    });

    return updated;
  },

  async listAuditLogs(action?: string, limit = 100) {
    const filter = action ? { action } : {};
    return AuditLogModel.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
  },

  async getSystemOverview() {
    const [jobRuns, flags, totalRuns, failedRuns] = await Promise.all([
      JobRunModel.find({}).sort({ startedAt: -1 }).limit(30).lean(),
      FeatureFlagModel.find({}).sort({ key: 1 }).lean(),
      JobRunModel.countDocuments({}),
      JobRunModel.countDocuments({ status: "FAILED" }),
    ]);
    return {
      jobRuns,
      flags,
      errorRatePercent:
        totalRuns === 0 ? 0 : Math.round((failedRuns / totalRuns) * 1000) / 10,
    };
  },

  async upsertFeatureFlag(
    key: string,
    value: string | boolean | number,
    description: string | undefined,
    adminId: string,
    requestId?: string,
  ) {
    const flag = await FeatureFlagModel.findOneAndUpdate(
      { key },
      { $set: { value, description, updatedById: adminId } },
      { upsert: true, new: true },
    );
    await recordAuditLog({
      actorId: adminId,
      actorRole: "ADMIN",
      action: "FEATURE_FLAG_UPDATED",
      targetType: "FeatureFlag",
      targetId: key,
      requestId,
      metadata: { value },
    });
    return flag;
  },
};
