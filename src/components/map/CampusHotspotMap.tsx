"use client";

import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";

interface Hotspot {
  zone: string;
  publicAreaLabel: string;
  count: number;
  lat: number;
  lng: number;
}

export function CampusHotspotMap() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { data } = useQuery<{ hotspots: Hotspot[] }>({
    queryKey: ["public-map-hotspots"],
    queryFn: async () => (await fetch("/api/public/map")).json(),
  });

  useEffect(() => {
    const el = containerRef.current;
    const hotspots = data?.hotspots ?? [];
    if (!el || hotspots.length === 0) return;

    let mapInstance: import("leaflet").Map | null = null;
    let cancelled = false;

    async function initMap() {
      const L = await import("leaflet");
      if (cancelled || !el) return;

      const center = hotspots[0]!;
      mapInstance = L.map(el).setView([center.lat, center.lng], 15);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
      }).addTo(mapInstance);

      for (const h of hotspots) {
        L.circleMarker([h.lat, h.lng], {
          radius: Math.min(28, 10 + h.count * 2),
          color: "#2563eb",
          fillColor: "#3b82f6",
          fillOpacity: 0.45,
        })
          .bindPopup(`<strong>${h.zone}</strong><br/>${h.count} open found items (generalized area)`)
          .addTo(mapInstance);
      }
    }

    void initMap();
    return () => {
      cancelled = true;
      mapInstance?.remove();
    };
  }, [data]);

  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold">
          <MapPin className="h-4 w-4 text-primary" />
          LPU Campus Found-Item Hotspots (Generalized Zones)
        </h2>
        <span className="text-xs text-muted-foreground">
          Coordinates generalized to ~110m zone centroids
        </span>
      </div>

      <link
        rel="stylesheet"
        href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"
        crossOrigin=""
      />
      <div
        ref={containerRef}
        className="h-64 w-full overflow-hidden rounded-lg border border-border bg-muted/40"
      />

      <div className="flex flex-wrap gap-2">
        {(data?.hotspots ?? []).map((h) => (
          <Badge key={h.zone} tone="info">
            {h.zone}: {h.count}
          </Badge>
        ))}
      </div>
    </div>
  );
}
