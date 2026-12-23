import { NextResponse } from "next/server";
import { PUBLIC_VISIBLE_ITEM_STATUSES } from "@/lib/constants";
import { withApiHandler } from "@/server/policies/rbac";
import { ItemModel } from "@/server/models";
import { taxonomyRepository } from "@/server/repositories/taxonomyRepository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiHandler(async () => {
  const [locations, items] = await Promise.all([
    taxonomyRepository.listLocations(true),
    ItemModel.find({
      type: "FOUND",
      status: { $in: [...PUBLIC_VISIBLE_ITEM_STATUSES] },
    })
      .select("locationId")
      .lean(),
  ]);

  const counts = new Map<string, number>();
  for (const item of items) {
    if (!item.locationId) continue;
    const lid = String(item.locationId);
    counts.set(lid, (counts.get(lid) ?? 0) + 1);
  }

  // Group by zone and generalize coordinates (round to 3 decimals ~110m radius) so exact spot is never revealed
  const zones = new Map<
    string,
    {
      zone: string;
      publicAreaLabel: string;
      count: number;
      latSum: number;
      lngSum: number;
      coords: number;
    }
  >();

  for (const loc of locations) {
    const c = counts.get(loc._id.toString()) ?? 0;
    const entry = zones.get(loc.zone) ?? {
      zone: loc.zone,
      publicAreaLabel: loc.publicAreaLabel,
      count: 0,
      latSum: 0,
      lngSum: 0,
      coords: 0,
    };
    entry.count += c;
    if (typeof loc.lat === "number" && typeof loc.lng === "number") {
      entry.latSum += loc.lat;
      entry.lngSum += loc.lng;
      entry.coords += 1;
    }
    zones.set(loc.zone, entry);
  }

  const hotspots = Array.from(zones.values()).map((z) => ({
    zone: z.zone,
    publicAreaLabel: z.publicAreaLabel,
    count: z.count,
    lat: z.coords > 0 ? Math.round((z.latSum / z.coords) * 1000) / 1000 : 31.255,
    lng: z.coords > 0 ? Math.round((z.lngSum / z.coords) * 1000) / 1000 : 75.705,
  }));

  return NextResponse.json({ hotspots });
});
