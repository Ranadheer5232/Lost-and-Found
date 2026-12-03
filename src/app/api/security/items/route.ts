import { NextResponse } from "next/server";
import { requireRole, withApiHandler } from "@/server/policies/rbac";
import { ItemModel } from "@/server/models";
import { taxonomyRepository } from "@/server/repositories/taxonomyRepository";
import { toReporterDTO } from "@/server/dtos/itemDto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiHandler(async () => {
  await requireRole(["SECURITY", "ADMIN"]);
  const [items, categories, locations] = await Promise.all([
    ItemModel.find({ type: "FOUND" }).sort({ createdAt: -1 }).limit(100),
    taxonomyRepository.listCategories(false),
    taxonomyRepository.listLocations(false),
  ]);
  const catMap = new Map(categories.map((c) => [c._id.toString(), c]));
  const locMap = new Map(locations.map((l) => [l._id.toString(), l]));

  return NextResponse.json({
    items: items.map((item) =>
      toReporterDTO(
        item,
        catMap.get(item.categoryId.toString()) ?? null,
        item.locationId ? (locMap.get(item.locationId.toString()) ?? null) : null,
      ),
    ),
  });
});
