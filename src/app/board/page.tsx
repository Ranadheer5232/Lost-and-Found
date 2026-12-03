"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Map, Radio, Search } from "lucide-react";
import { CampusHotspotMap } from "@/components/map/CampusHotspotMap";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { formatDate, toLocalDayBoundaryIso } from "@/lib/utils";
import type { PublicItemDTO } from "@/server/dtos/itemDto";

export default function PublicBoardPage() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [zone, setZone] = useState("");
  const [type, setType] = useState<"ALL" | "FOUND" | "LOST">("ALL");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [showMap, setShowMap] = useState(false);
  const [liveConnected, setLiveConnected] = useState(false);
  const [cursorStack, setCursorStack] = useState<string[]>([]);
  const currentCursor = cursorStack[cursorStack.length - 1];

  useEffect(() => {
    const es = new EventSource("/api/public/stream");
    es.addEventListener("connected", () => setLiveConnected(true));
    es.addEventListener("board-update", () => {
      void qc.invalidateQueries({ queryKey: ["public-board"] });
      void qc.invalidateQueries({ queryKey: ["public-map-hotspots"] });
    });
    es.onerror = () => setLiveConnected(false);
    return () => {
      es.close();
    };
  }, [qc]);

  const { data: catData } = useQuery({
    queryKey: ["public-categories"],
    queryFn: async () => (await fetch("/api/categories")).json(),
  });
  const { data: locData } = useQuery({
    queryKey: ["public-locations"],
    queryFn: async () => (await fetch("/api/locations")).json(),
  });

  const zones: string[] = Array.from(
    new Set((locData?.locations ?? []).map((l: { zone: string }) => l.zone)),
  );

  const fromIso = from ? toLocalDayBoundaryIso(from, false) : undefined;
  const toIso = to ? toLocalDayBoundaryIso(to, true) : undefined;

  const { data, isLoading } = useQuery<{
    items: PublicItemDTO[];
    nextCursor: string | null;
    hasMore: boolean;
  }>({
    queryKey: ["public-board", q, categoryId, zone, type, fromIso ?? "", toIso ?? "", currentCursor],
    queryFn: async () => {
      const sp = new URLSearchParams();
      if (q) sp.set("q", q);
      if (categoryId) sp.set("categoryId", categoryId);
      if (zone) sp.set("zone", zone);
      sp.set("type", type);
      if (fromIso) sp.set("from", fromIso);
      if (toIso) sp.set("to", toIso);
      if (currentCursor) sp.set("cursor", currentCursor);
      const res = await fetch(`/api/public/board?${sp.toString()}`, { cache: "no-store" });
      return res.json();
    },
  });

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div>
          <h1 className="font-serif text-2xl font-bold tracking-tight">
            LPU Public Lost &amp; Found Register
          </h1>
          <p className="text-sm text-muted-foreground">
            Photos are blurred and locations generalized to protect owner privacy.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded border border-border bg-card px-2.5 py-1 text-xs text-muted-foreground">
            <Radio
              className={`h-3.5 w-3.5 ${liveConnected ? "text-emerald-600" : "text-muted-foreground"}`}
            />
            {liveConnected ? "Live register updates" : "Connecting live..."}
          </span>
          <Button variant="outline" size="sm" onClick={() => setShowMap((v) => !v)}>
            <Map className="h-4 w-4" />
            {showMap ? "Hide Campus Map" : "Campus Hotspot Map"}
          </Button>
        </div>
      </div>

      {showMap ? <CampusHotspotMap /> : null}

      <div className="flex flex-wrap gap-2">
        {(
          [
            { value: "ALL", label: "All Reports (Lost & Found)" },
            { value: "FOUND", label: "Found Items" },
            { value: "LOST", label: "Lost Notices" },
          ] as const
        ).map((tab) => (
          <Button
            key={tab.value}
            variant={type === tab.value ? "primary" : "outline"}
            size="sm"
            onClick={() => {
              setCursorStack([]);
              setType(tab.value);
            }}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <Label htmlFor="board-q">Search item, brand, or color</Label>
            <div className="relative mt-1">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                id="board-q"
                className="pl-9"
                placeholder="Calculator, MacBook, UMS card, black..."
                value={q}
                onChange={(e) => {
                  setCursorStack([]);
                  setQ(e.target.value);
                }}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="board-cat">Category</Label>
            <Select
              id="board-cat"
              className="mt-1"
              value={categoryId}
              onChange={(e) => {
                setCursorStack([]);
                setCategoryId(e.target.value);
              }}
            >
              <option value="">All Categories</option>
              {(catData?.categories ?? []).map((c: { _id: string; name: string }) => (
                <option key={c._id} value={c._id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="board-zone">LPU Campus Zone</Label>
            <Select
              id="board-zone"
              className="mt-1"
              value={zone}
              onChange={(e) => {
                setCursorStack([]);
                setZone(e.target.value);
              }}
            >
              <option value="">All Zones</option>
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label htmlFor="board-from">From</Label>
              <Input
                id="board-from"
                type="date"
                className="mt-1"
                value={from}
                onChange={(e) => {
                  setCursorStack([]);
                  setFrom(e.target.value);
                }}
              />
            </div>
            <div>
              <Label htmlFor="board-to">To</Label>
              <Input
                id="board-to"
                type="date"
                className="mt-1"
                value={to}
                onChange={(e) => {
                  setCursorStack([]);
                  setTo(e.target.value);
                }}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-64 animate-pulse rounded-md border border-border bg-muted/40" />
          ))}
        </div>
      ) : !data?.items?.length ? (
        <Card>
          <CardContent className="p-10 text-center text-sm text-muted-foreground">
            No items match your current filters.
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.items.map((item) => (
              <Card key={item.id} className="flex flex-col justify-between overflow-hidden rounded-md">
                <div>
                  {item.blurredImageUrls[0] ? (
                    <div className="relative h-44 w-full overflow-hidden bg-muted">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.blurredImageUrls[0]}
                        alt={`Blurred preview of ${item.title}`}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute bottom-2 left-2 rounded bg-black/65 px-2 py-0.5 text-[10px] font-medium text-white">
                        Privacy blurred
                      </span>
                    </div>
                  ) : (
                    <div className="flex h-44 items-center justify-center bg-muted/50 text-xs text-muted-foreground">
                      No photo attached ({item.type})
                    </div>
                  )}
                  <CardHeader>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Badge tone={item.type === "FOUND" ? "info" : "warning"}>
                          {item.type}
                        </Badge>
                        <Badge tone="neutral">{item.category.name}</Badge>
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {formatDate(item.occurredAt)}
                      </span>
                    </div>
                    <CardTitle className="pt-1 text-base">{item.title}</CardTitle>
                    <CardDescription className="line-clamp-2">
                      {item.redactedDescription}
                    </CardDescription>
                  </CardHeader>
                </div>
                <CardContent className="flex items-center justify-between border-t border-border pt-3 text-xs text-muted-foreground">
                  <span>{item.generalArea}</span>
                  <Link href={`/board/${item.id}`}>
                    <Button variant="outline" size="sm">View</Button>
                  </Link>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="flex items-center justify-between pt-2">
            <Button
              variant="outline"
              size="sm"
              disabled={cursorStack.length === 0}
              onClick={() => setCursorStack((prev) => prev.slice(0, -1))}
            >
              Previous Page
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!data.hasMore || !data.nextCursor}
              onClick={() => {
                if (data.nextCursor) setCursorStack((prev) => [...prev, data.nextCursor!]);
              }}
            >
              Next Page
            </Button>
          </div>
        </>
      )}
    </main>
  );
}
