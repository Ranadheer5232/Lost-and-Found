import { DEFAULT_MATCH_THRESHOLD } from "@/lib/constants";
import { toPublicDTO } from "@/server/dtos/itemDto";
import {
  FeatureFlagModel,
  ItemModel,
  MatchModel,
  type IItem,
} from "@/server/models";
import { ForbiddenError, NotFoundError } from "@/server/policies/errors";
import type { AuthenticatedActor } from "@/server/policies/guards";
import { getNotificationProvider } from "@/server/providers/notification";
import { taxonomyRepository } from "@/server/repositories/taxonomyRepository";
import { LexicalMatchingStrategy, type MatchingStrategy } from "@/server/matching/strategy";
import { HybridMatchingStrategy } from "@/server/matching/hybridStrategy";
import { registerOnItemCreatedHook } from "./itemService";

const OPEN_STATUSES = ["REPORTED", "IN_CUSTODY", "MATCHED", "AGEING"];

let activeStrategyFactory: ((mode: string) => MatchingStrategy) | null = null;

export function registerStrategyFactory(factory: (mode: string) => MatchingStrategy): void {
  activeStrategyFactory = factory;
}

async function resolveStrategy(): Promise<MatchingStrategy> {
  const flag = await FeatureFlagModel.findOne({ key: "matchingStrategy" }).lean();
  const mode = typeof flag?.value === "string" ? flag.value : "lexical";
  if (activeStrategyFactory) {
    return activeStrategyFactory(mode);
  }
  return mode === "hybrid" ? new HybridMatchingStrategy() : new LexicalMatchingStrategy();
}

export const matchingService = {
  async evaluateMatchesForItem(itemId: string, threshold = DEFAULT_MATCH_THRESHOLD) {
    const sourceItem = await ItemModel.findById(itemId);
    if (!sourceItem || !OPEN_STATUSES.includes(sourceItem.status)) {
      return [];
    }

    const oppositeType = sourceItem.type === "LOST" ? "FOUND" : "LOST";
    const candidates = await ItemModel.find({
      type: oppositeType,
      status: { $in: OPEN_STATUSES },
      _id: { $ne: sourceItem._id },
    })
      .sort({ createdAt: -1 })
      .limit(100);

    if (candidates.length === 0) return [];

    const locations = await taxonomyRepository.listLocations(false);
    const locMap = new Map(locations.map((l) => [l._id.toString(), l]));
    const strategy = await resolveStrategy();

    const createdOrUpdated = [];
    for (const candidate of candidates) {
      const lostItem: IItem = sourceItem.type === "LOST" ? sourceItem : candidate;
      const foundItem: IItem = sourceItem.type === "FOUND" ? sourceItem : candidate;

      const result = await strategy.score({
        lostItem,
        foundItem,
        lostLocation: lostItem.locationId
          ? (locMap.get(lostItem.locationId.toString()) ?? null)
          : null,
        foundLocation: foundItem.locationId
          ? (locMap.get(foundItem.locationId.toString()) ?? null)
          : null,
      });

      if (result.score < threshold) continue;

      const matchDoc = await MatchModel.findOneAndUpdate(
        { lostItemId: lostItem._id, foundItemId: foundItem._id },
        {
          $set: {
            score: result.score,
            strategy: result.strategy,
            breakdown: result.breakdown,
            explanations: result.explanations,
          },
          $setOnInsert: { status: "SUGGESTED" },
        },
        { upsert: true, new: true },
      );

      createdOrUpdated.push(matchDoc);

      // Update status to MATCHED if still REPORTED
      if (lostItem.status === "REPORTED") {
        await ItemModel.updateOne(
          { _id: lostItem._id, status: "REPORTED" },
          { $set: { status: "MATCHED" }, $inc: { version: 1 } },
        );
      }

      // Notify lost item reporter using strictly public info (never private details)
      await getNotificationProvider().notify({
        userId: lostItem.reportedById.toString(),
        type: "MATCH_FOUND",
        title: `Potential match found (${result.score}% confidence)`,
        body: `A found "${foundItem.title}" in ${foundItem.generalArea} may match your lost report.`,
        link: "/matches",
      });
    }

    return createdOrUpdated;
  },

  async getMatchesForActor(actor: AuthenticatedActor) {
    const isPrivileged = actor.role === "SECURITY" || actor.role === "ADMIN";
    let matchFilter: Record<string, unknown> = { status: { $ne: "DISMISSED" } };

    if (!isPrivileged) {
      const myItems = await ItemModel.find({ reportedById: actor.id }).select("_id").lean();
      const myIds = myItems.map((i) => i._id);
      if (myIds.length === 0) return [];
      matchFilter = {
        status: { $ne: "DISMISSED" },
        $or: [{ lostItemId: { $in: myIds } }, { foundItemId: { $in: myIds } }],
      };
    }

    const matches = await MatchModel.find(matchFilter).sort({ score: -1, updatedAt: -1 }).limit(50);
    if (matches.length === 0) return [];

    const itemIds = new Set<string>();
    matches.forEach((m) => {
      itemIds.add(m.lostItemId.toString());
      itemIds.add(m.foundItemId.toString());
    });

    const [items, categories, locations] = await Promise.all([
      ItemModel.find({ _id: { $in: Array.from(itemIds) } }),
      taxonomyRepository.listCategories(false),
      taxonomyRepository.listLocations(false),
    ]);

    const itemMap = new Map(items.map((i) => [i._id.toString(), i]));
    const catMap = new Map(categories.map((c) => [c._id.toString(), c]));
    const locMap = new Map(locations.map((l) => [l._id.toString(), l]));

    return matches
      .map((m) => {
        const lost = itemMap.get(m.lostItemId.toString());
        const found = itemMap.get(m.foundItemId.toString());
        if (!lost || !found) return null;
        if (
          ["RETURNED", "DISPOSED"].includes(lost.status) ||
          ["RETURNED", "DISPOSED"].includes(found.status)
        ) {
          return null;
        }

        const isFinder = found.reportedById.toString() === actor.id;
        const isLostReporter = lost.reportedById.toString() === actor.id;
        const canClaim = !isFinder && !["RETURNED", "DISPOSED"].includes(found.status);

        // Strictly expose PUBLIC DTOs on match suggestions — never private details
        return {
          id: m._id.toString(),
          score: m.score,
          strategy: m.strategy,
          breakdown: m.breakdown,
          explanations: m.explanations,
          status: m.status,
          isFinder,
          isLostReporter,
          canClaim,
          lostItem: toPublicDTO(
            lost,
            catMap.get(lost.categoryId.toString()) ?? null,
            lost.locationId ? (locMap.get(lost.locationId.toString()) ?? null) : null,
          ),
          foundItem: toPublicDTO(
            found,
            catMap.get(found.categoryId.toString()) ?? null,
            found.locationId ? (locMap.get(found.locationId.toString()) ?? null) : null,
          ),
        };
      })
      .filter(Boolean);
  },

  async updateMatchStatus(
    matchId: string,
    status: "DISMISSED" | "LINKED",
    actor: AuthenticatedActor,
  ) {
    const match = await MatchModel.findById(matchId);
    if (!match) throw new NotFoundError("Match");

    if (actor.role !== "SECURITY" && actor.role !== "ADMIN") {
      const lost = await ItemModel.findById(match.lostItemId).select("reportedById").lean();
      if (!lost || lost.reportedById.toString() !== actor.id) {
        throw new ForbiddenError("Not permitted to update this match");
      }
    }

    match.status = status;
    await match.save();
    return match;
  },
};

// Automatically evaluate matches whenever an item is reported
registerOnItemCreatedHook(async (itemId) => {
  await matchingService.evaluateMatchesForItem(itemId);
});
