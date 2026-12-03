"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateTime } from "@/lib/utils";

interface CustodyTimelineResponse {
  item: { _id: string; title: string; type: string; status: string };
  verification: {
    valid: boolean;
    eventCount: number;
    headHash: string;
    brokenAtSequence?: number;
    reason?: string;
  };
  events: Array<{
    _id: string;
    sequence: number;
    eventType: string;
    actorRole: string;
    actorId?: { name?: string; email?: string };
    locationLabel: string;
    notes?: string;
    occurredAt: string;
    prevHash: string;
    hash: string;
  }>;
}

export default function CustodyTimelinePage() {
  const params = useParams<{ itemId: string }>();
  const { data, isLoading, error } = useQuery<CustodyTimelineResponse>({
    queryKey: ["custody", params.itemId],
    queryFn: async () => {
      const res = await fetch(`/api/custody/${params.itemId}`);
      if (!res.ok) throw new Error("Sign in required to view custody timeline");
      return res.json();
    },
  });

  if (isLoading) {
    return <main className="mx-auto max-w-4xl px-4 py-8 text-sm">Verifying custody chain...</main>;
  }
  if (error || !data) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-8 text-sm text-destructive">
        Sign in to inspect the custody chain.
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Custody Chain: {data.item.title}</CardTitle>
            <Badge tone="neutral">{data.item.status}</Badge>
          </div>
          <CardDescription>
            Append-only SHA-256 hash-linked custody events ({data.verification.eventCount} events).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.verification.valid ? (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-100">
              <ShieldCheck className="h-5 w-5 shrink-0" />
              <div>
                <p className="font-semibold">Chain Integrity Verified</p>
                <p className="break-all text-xs">Head Hash: {data.verification.headHash}</p>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100">
              <ShieldAlert className="h-5 w-5 shrink-0" />
              <div>
                <p className="font-semibold">Tampering Detected at Sequence #{data.verification.brokenAtSequence}</p>
                <p className="text-xs">{data.verification.reason}</p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <ol className="space-y-3">
        {data.events.map((ev) => (
          <li key={ev._id} className="rounded-xl border border-border bg-card p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Badge tone="info">#{ev.sequence}</Badge>
                <span className="font-semibold">{ev.eventType}</span>
                <Badge tone="neutral">{ev.actorRole}</Badge>
              </div>
              <span className="text-xs text-muted-foreground">{formatDateTime(ev.occurredAt)}</span>
            </div>
            <p className="mt-2 text-sm">
              Location: <span className="font-medium">{ev.locationLabel}</span>
              {ev.actorId?.name ? ` • Actor: ${ev.actorId.name}` : ""}
            </p>
            {ev.notes ? <p className="mt-1 text-sm text-muted-foreground">{ev.notes}</p> : null}
            <div className="mt-2 space-y-0.5 rounded bg-muted/50 p-2 font-mono text-[11px] text-muted-foreground">
              <p className="truncate">prevHash: {ev.prevHash}</p>
              <p className="truncate">hash: {ev.hash}</p>
            </div>
          </li>
        ))}
      </ol>
    </main>
  );
}
