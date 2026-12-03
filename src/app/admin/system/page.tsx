"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useApp } from "@/components/providers/AppProviders";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { formatDateTime } from "@/lib/utils";

export default function AdminSystemPage() {
  const { user, toast } = useApp();
  const qc = useQueryClient();
  const [flagKey, setFlagKey] = useState("matchingStrategy");
  const [flagVal, setFlagVal] = useState("hybrid");

  const { data } = useQuery({
    queryKey: ["admin-system"],
    enabled: user?.role === "ADMIN",
    queryFn: async () => (await fetch("/api/admin/system")).json(),
  });

  if (user?.role !== "ADMIN") {
    return <main className="mx-auto max-w-4xl px-4 py-10 text-sm text-destructive">Admin access required.</main>;
  }

  async function saveFlag(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/system", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: flagKey, value: flagVal }),
    });
    if (res.ok) {
      toast("Feature flag saved", `${flagKey}=${flagVal}`, "success");
      await qc.invalidateQueries({ queryKey: ["admin-system"] });
    }
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight">System Health, Jobs &amp; Feature Flags</h1>
        <Badge tone={(data?.errorRatePercent ?? 0) > 10 ? "danger" : "success"}>
          Job Error Rate: {data?.errorRatePercent ?? 0}%
        </Badge>
      </div>

      <Card>
        <CardHeader><CardTitle>Feature Flags</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={saveFlag} className="flex flex-wrap items-end gap-3">
            <div>
              <Label htmlFor="flagKey">Flag Key</Label>
              <Input id="flagKey" value={flagKey} onChange={(e) => setFlagKey(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="flagVal">Value</Label>
              <Input id="flagVal" value={flagVal} onChange={(e) => setFlagVal(e.target.value)} />
            </div>
            <Button type="submit" size="sm">Save Flag</Button>
          </form>
          <div className="space-y-2 text-sm">
            {(data?.flags ?? []).map((f: { _id: string; key: string; value: unknown; updatedAt: string }) => (
              <div key={f._id} className="flex justify-between rounded border border-border p-2">
                <code>{f.key}</code>
                <span>{String(f.value)}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Recent Job Runs</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          {(data?.jobRuns ?? []).map(
            (run: {
              _id: string;
              jobName: string;
              status: string;
              startedAt: string;
              summary?: Record<string, unknown>;
            }) => (
              <div key={run._id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-border p-2.5">
                <div>
                  <span className="font-semibold">{run.jobName}</span>
                  <p className="text-xs text-muted-foreground">{formatDateTime(run.startedAt)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <code className="text-xs">{JSON.stringify(run.summary ?? {})}</code>
                  <Badge tone={run.status === "SUCCEEDED" ? "success" : "danger"}>{run.status}</Badge>
                </div>
              </div>
            ),
          )}
        </CardContent>
      </Card>
    </main>
  );
}
