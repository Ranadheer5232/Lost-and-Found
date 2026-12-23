import mongoose from "mongoose";
import { toPublicDTO, type PublicItemDTO } from "@/server/dtos/itemDto";
import { ItemModel } from "@/server/models";
import { getBoardCacheVersion, getCachedJson, setCachedJson } from "@/server/providers/cache";
import { taxonomyRepository } from "@/server/repositories/taxonomyRepository";
import { PUBLIC_VISIBLE_ITEM_STATUSES } from "@/lib/constants";
import { buildDateRangeFilter } from "@/lib/utils";

export interface PublicBoardQuery {
  q?: string;
  categoryId?: string;
  zone?: string;
  locationId?: string;
  type?: "ALL" | "FOUND" | "LOST";
  from?: string;
  to?: string;
  cursor?: string;
  limit?: number;
}

export interface PublicBoardResponse {
  items: PublicItemDTO[];
  nextCursor: string | null;
  hasMore: boolean;
}

export const publicBoardService = {
  async listPublicBoard(query: PublicBoardQuery): Promise<PublicBoardResponse> {
    const limit = Math.min(Math.max(query.limit ?? 12, 1), 48);
    const boundedQ = query.q?.trim().slice(0, 100) || undefined;
    const cacheKey = `board:v${getBoardCacheVersion()}:${JSON.stringify({ ...query, q: boundedQ, limit })}`;

    if (process.env.NODE_ENV !== "test") {
      const cached = await getCachedJson<PublicBoardResponse>(cacheKey);
      if (cached) return cached;
    }

    const [categories, locations] = await Promise.all([
      taxonomyRepository.listCategories(false),
      taxonomyRepository.listLocations(false),
    ]);
    const catMap = new Map(categories.map((c) => [c._id.toString(), c]));
    const locMap = new Map(locations.map((l) => [l._id.toString(), l]));

    const filter: Record<string, unknown> = {
      status: { $in: [...PUBLIC_VISIBLE_ITEM_STATUSES] },
    };
    if (query.type && query.type !== "ALL") {
      filter.type = query.type;
    }

    if (query.categoryId && mongoose.isValidObjectId(query.categoryId)) {
      filter.categoryId = new mongoose.Types.ObjectId(query.categoryId);
    }

    if (query.locationId && mongoose.isValidObjectId(query.locationId)) {
      filter.locationId = new mongoose.Types.ObjectId(query.locationId);
    } else if (query.zone) {
      const matchingLocIds = locations
        .filter((l) => l.zone.toLowerCase() === query.zone!.toLowerCase())
        .map((l) => l._id);
      filter.locationId = { $in: matchingLocIds };
    }

    const occurredRange = buildDateRangeFilter(query.from, query.to);
    if (occurredRange) {
      filter.occurredAt = occurredRange;
    }

    if (boundedQ) {
      const escaped = boundedQ.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rx = new RegExp(escaped, "i");
      // Stage A: use public-safe regex fields exclusively while production text index is migrated
      filter.$or = [
        { title: rx },
        { redactedDescription: rx },
        { generalArea: rx },
        { "attributes.brand": rx },
        { "attributes.color": rx },
      ];
    }

    if (query.cursor && mongoose.isValidObjectId(query.cursor)) {
      filter._id = { $lt: new mongoose.Types.ObjectId(query.cursor) };
    }

    const rows = await ItemModel.find(filter)
      .select("-embedding")
      .sort({ _id: -1 })
      .limit(limit + 1)
      .lean();

    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore && sliced.length > 0 ? String(sliced[sliced.length - 1]!._id) : null;

    const items = sliced.map((item) =>
      toPublicDTO(
        item,
        catMap.get(String(item.categoryId)) ?? null,
        item.locationId ? (locMap.get(String(item.locationId)) ?? null) : null,
      ),
    );

    const response: PublicBoardResponse = { items, nextCursor, hasMore };
    if (process.env.NODE_ENV !== "test") {
      await setCachedJson(cacheKey, response, 30);
    }
    return response;
  },
};
