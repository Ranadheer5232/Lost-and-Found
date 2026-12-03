import {
  AgeingPolicyModel,
  CategoryModel,
  ItemModel,
  JobRunModel,
  UserModel,
} from "@/server/models";
import { ConflictError, NotFoundError } from "@/server/policies/errors";
import type { AuthenticatedActor } from "@/server/policies/guards";
import { getNotificationProvider } from "@/server/providers/notification";
import { taxonomyRepository } from "@/server/repositories/taxonomyRepository";
import type { DisposeItemInput, UpsertAgeingPolicyInput } from "@/server/validators/ageing";
import { recordAuditLog } from "./auditService";
import { custodyService } from "./custodyService";

export const ageingService = {
  async listPolicies() {
    return AgeingPolicyModel.find({}).populate("categoryId", "name slug").sort({ scope: 1 });
  },

  async upsertPolicy(input: UpsertAgeingPolicyInput, adminId: string, requestId?: string) {
    const categoryId = input.scope === "GLOBAL" ? null : (input.categoryId ?? null);
    const doc = await AgeingPolicyModel.findOneAndUpdate(
      { scope: input.scope, categoryId },
      {
        $set: {
          notifyAfterDays: input.notifyAfterDays,
          disposeAfterDays: input.disposeAfterDays,
          active: input.active,
        },
      },
      { upsert: true, new: true },
    );
    await recordAuditLog({
      actorId: adminId,
      actorRole: "ADMIN",
      action: "AGEING_POLICY_UPSERTED",
      targetType: "AgeingPolicy",
      targetId: doc._id.toString(),
      requestId,
      metadata: { scope: input.scope, notifyAfterDays: input.notifyAfterDays, disposeAfterDays: input.disposeAfterDays },
    });
    return doc;
  },

  async runAgeingSweep(referenceDate = new Date(), triggeredByUserId?: string) {
    const jobRun = await JobRunModel.create({
      jobName: "ageing-sweep",
      status: "RUNNING",
      startedAt: new Date(),
    });

    try {
      const [policies, categories, admins, locations] = await Promise.all([
        AgeingPolicyModel.find({ active: true }).lean(),
        CategoryModel.find({}).lean(),
        UserModel.find({ role: "ADMIN", active: true }).select("_id").lean(),
        taxonomyRepository.listLocations(false),
      ]);

      const globalPolicy = policies.find((p) => p.scope === "GLOBAL");
      const catPolicyMap = new Map(
        policies
          .filter((p) => p.scope === "CATEGORY" && p.categoryId)
          .map((p) => [String(p.categoryId), p]),
      );
      const catMap = new Map(categories.map((c) => [String(c._id), c]));
      const locMap = new Map(locations.map((l) => [String(l._id), l]));

      // Choose a system/admin actor for CustodyEvent attribution
      const systemActorId =
        triggeredByUserId ?? (admins[0]?._id ? String(admins[0]._id) : "000000000000000000000000");

      const candidateItems = await ItemModel.find({
        type: "FOUND",
        status: { $in: ["REPORTED", "IN_CUSTODY", "MATCHED", "AGEING"] },
      });

      let notifiedCount = 0;
      let eligibleCount = 0;

      for (const item of candidateItems) {
        const catId = String(item.categoryId);
        const catOverride = catPolicyMap.get(catId);
        const catDef = catMap.get(catId);

        const notifyDays =
          catOverride?.notifyAfterDays ??
          catDef?.defaultAgeingNotifyDays ??
          globalPolicy?.notifyAfterDays ??
          30;
        const disposeDays =
          catOverride?.disposeAfterDays ??
          catDef?.defaultAgeingDisposeDays ??
          globalPolicy?.disposeAfterDays ??
          60;

        const ageDays =
          (referenceDate.getTime() - new Date(item.createdAt).getTime()) / (1000 * 60 * 60 * 24);
        const locId = item.locationId ? String(item.locationId) : null;
        const locName =
          (locId ? locMap.get(locId)?.name : undefined) ?? item.customLocation ?? item.generalArea;

        if (ageDays >= disposeDays && item.status !== "ELIGIBLE_FOR_DISPOSAL") {
          await ItemModel.updateOne(
            { _id: item._id, version: item.version },
            {
              $set: {
                status: "ELIGIBLE_FOR_DISPOSAL",
                eligibleForDisposalAt: referenceDate,
                ...(item.ageingNotifiedAt ? {} : { ageingNotifiedAt: referenceDate }),
              },
              $inc: { version: 1 },
            },
          );
          await custodyService.appendEvent({
            itemId: String(item._id),
            eventType: "MARKED_ELIGIBLE_FOR_DISPOSAL",
            actorId: systemActorId,
            actorRole: "ADMIN",
            locationId: locId,
            locationLabel: locName,
            notes: `Item exceeded ${disposeDays}-day retention threshold (${Math.floor(ageDays)}d)`,
            occurredAt: referenceDate,
          });
          for (const admin of admins) {
            await getNotificationProvider().notify({
              userId: String(admin._id),
              type: "DISPOSAL_NOTICE",
              title: "Item Eligible for Disposal",
              body: `"${item.title}" has reached ${Math.floor(ageDays)} days unclaimed.`,
              link: "/admin/ageing",
            });
          }
          eligibleCount++;
        } else if (ageDays >= notifyDays && !item.ageingNotifiedAt) {
          await ItemModel.updateOne(
            { _id: item._id, version: item.version },
            {
              $set: {
                status: "AGEING",
                ageingNotifiedAt: referenceDate,
              },
              $inc: { version: 1 },
            },
          );
          await custodyService.appendEvent({
            itemId: String(item._id),
            eventType: "MARKED_AGEING",
            actorId: systemActorId,
            actorRole: "ADMIN",
            locationId: locId,
            locationLabel: locName,
            notes: `Item reached ${notifyDays}-day ageing threshold (${Math.floor(ageDays)}d)`,
            occurredAt: referenceDate,
          });
          await getNotificationProvider().notify({
            userId: String(item.reportedById),
            type: "AGEING_WARNING",
            title: "Unclaimed Item Ageing Notice",
            body: `Found report "${item.title}" has been unclaimed for ${Math.floor(ageDays)} days.`,
            link: `/items/${String(item._id)}`,
          });
          notifiedCount++;
        }
      }

      const summary = {
        scanned: candidateItems.length,
        notifiedCount,
        eligibleCount,
      };

      await JobRunModel.updateOne(
        { _id: jobRun._id },
        { $set: { status: "SUCCEEDED", finishedAt: new Date(), summary } },
      );

      return summary;
    } catch (err) {
      await JobRunModel.updateOne(
        { _id: jobRun._id },
        {
          $set: {
            status: "FAILED",
            finishedAt: new Date(),
            error: err instanceof Error ? err.message : "Ageing job error",
          },
        },
      );
      throw err;
    }
  },

  async approveDisposal(
    itemId: string,
    input: DisposeItemInput,
    admin: AuthenticatedActor,
    requestId?: string,
    ip?: string,
  ) {
    const item = await ItemModel.findById(itemId);
    if (!item) throw new NotFoundError("Item");
    if (!["AGEING", "ELIGIBLE_FOR_DISPOSAL"].includes(item.status)) {
      throw new ConflictError(
        `Only AGEING or ELIGIBLE_FOR_DISPOSAL items can be disposed (current: ${item.status})`,
      );
    }

    const expectedVersion = input.version ?? item.version;
    const disposedAt = new Date();
    const updated = await ItemModel.findOneAndUpdate(
      { _id: item._id, version: expectedVersion },
      {
        $set: {
          status: "DISPOSED",
          disposalInfo: {
            disposition: input.disposition,
            reason: input.reason,
            approvedById: admin.id,
            disposedAt,
          },
        },
        $inc: { version: 1 },
      },
      { new: true },
    );
    if (!updated) throw new ConflictError("Item modified concurrently");

    const loc = item.locationId
      ? await taxonomyRepository.findLocationById(String(item.locationId))
      : null;
    await custodyService.appendEvent({
      itemId,
      eventType: "DISPOSED",
      actorId: admin.id,
      actorRole: admin.role,
      locationId: item.locationId ? String(item.locationId) : null,
      locationLabel: loc?.name ?? item.customLocation ?? item.generalArea,
      notes: `Disposed (${input.disposition}): ${input.reason}`,
      occurredAt: disposedAt,
    });

    await recordAuditLog({
      actorId: admin.id,
      actorRole: admin.role,
      action: "ITEM_DISPOSED",
      targetType: "Item",
      targetId: itemId,
      requestId,
      ip,
      metadata: { disposition: input.disposition, reason: input.reason },
    });

    return updated;
  },

  async listDisposalQueue() {
    return ItemModel.find({
      status: { $in: ["AGEING", "ELIGIBLE_FOR_DISPOSAL", "DISPOSED"] },
    })
      .sort({ createdAt: 1 })
      .limit(100)
      .lean();
  },
};
