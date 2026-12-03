"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useApp } from "@/components/providers/AppProviders";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { formatDate } from "@/lib/utils";
import { DISPOSAL_DISPOSITIONS } from "@/lib/constants";

export default function AdminAgeingPage() {
  const { user, toast } = useApp();
  const qc = useQueryClient();

  const [scope, setScope] = useState<"GLOBAL" | "CATEGORY">("GLOBAL");
  const [categoryId, setCategoryId] = useState("");
  const [notifyDays, setNotifyDays] = useState(30);
  const [disposeDays, setDisposeDays] = useState(60);

  const [dispositions, setDispositions] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});

  const { data: policiesData } = useQuery({
    queryKey: ["ageing-policies"],
    enabled: user?.role === "ADMIN",
    queryFn: async () => (await fetch("/api/admin/ageing-policies")).json(),
  });
  const { data: categoriesData } = useQuery({
    queryKey: ["categories"],
    enabled: user?.role === "ADMIN",
    queryFn: async () => (await fetch("/api/categories")).json(),
  });
  const { data: queueData } = useQuery({
    queryKey: ["disposal-queue"],
    enabled: user?.role === "ADMIN",
    queryFn: async () => (await fetch("/api/admin/disposal-queue")).json(),
  });

  if (user?.role !== "ADMIN") {
    return (
      <main className="mx-auto max-w-4xl px-4 py-10 text-sm text-destructive">
        Admin access required.
      </main>
    );
  }

  async function savePolicy(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/ageing-policies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        scope,
        categoryId: scope === "CATEGORY" ? categoryId : null,
        notifyAfterDays: Number(notifyDays),
        disposeAfterDays: Number(disposeDays),
        active: true,
      }),
    });
    if (res.ok) {
      toast("Policy saved", undefined, "success");
      await qc.invalidateQueries({ queryKey: ["ageing-policies"] });
    } else {
      const err = await res.json();
      toast("Save failed", err?.error?.message, "error");
    }
  }

  async function runAgeingJob() {
    const res = await fetch("/api/jobs/ageing", { method: "POST" });
    const json = await res.json();
    if (res.ok) {
      toast(
        "Ageing sweep complete",
        `Notified: ${json.summary.notifiedCount}, Disposal-eligible: ${json.summary.eligibleCount}`,
        "success",
      );
      await qc.invalidateQueries({ queryKey: ["disposal-queue"] });
    }
  }

  async function approveDisposal(item: { _id: string; version: number }) {
    const res = await fetch(`/api/admin/items/${item._id}/dispose`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        disposition: dispositions[item._id] || "DONATED",
        reason: reasons[item._id] || "Retention period expired; approved for campus donation",
        version: item.version,
      }),
    });
    if (res.ok) {
      toast("Item disposed", "Custody and audit records updated.", "success");
      await qc.invalidateQueries({ queryKey: ["disposal-queue"] });
    } else {
      const err = await res.json();
      toast("Disposal failed", err?.error?.message, "error");
    }
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Ageing Policies &amp; Disposal</h1>
          <p className="text-sm text-muted-foreground">
            Configure retention thresholds and approve final item dispositions with custody logging.
          </p>
        </div>
        <Button onClick={runAgeingJob}>Run Ageing Sweep Now</Button>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Configure Retention Policy</CardTitle>
            <CardDescription>Global default or per-category override.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={savePolicy} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="scope">Scope</Label>
                  <Select
                    id="scope"
                    value={scope}
                    onChange={(e) => setScope(e.target.value as "GLOBAL" | "CATEGORY")}
                  >
                    <option value="GLOBAL">Global Default</option>
                    <option value="CATEGORY">Category Override</option>
                  </Select>
                </div>
                {scope === "CATEGORY" ? (
                  <div>
                    <Label htmlFor="catId">Category</Label>
                    <Select
                      id="catId"
                      value={categoryId}
                      onChange={(e) => setCategoryId(e.target.value)}
                    >
                      <option value="">Select category...</option>
                      {(categoriesData?.categories ?? []).map((c: { _id: string; name: string }) => (
                        <option key={c._id} value={c._id}>
                          {c.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="notifyDays">Notify After (days)</Label>
                  <Input
                    id="notifyDays"
                    type="number"
                    min={1}
                    value={notifyDays}
                    onChange={(e) => setNotifyDays(Number(e.target.value))}
                  />
                </div>
                <div>
                  <Label htmlFor="disposeDays">Eligible for Disposal (days)</Label>
                  <Input
                    id="disposeDays"
                    type="number"
                    min={2}
                    value={disposeDays}
                    onChange={(e) => setDisposeDays(Number(e.target.value))}
                  />
                </div>
              </div>
              <Button type="submit" size="sm">Save Policy</Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Active Policies</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {(policiesData?.policies ?? []).map(
              (p: {
                _id: string;
                scope: string;
                categoryId?: { name: string } | null;
                notifyAfterDays: number;
                disposeAfterDays: number;
              }) => (
                <div key={p._id} className="flex justify-between rounded border border-border p-2.5">
                  <span className="font-medium">
                    {p.scope === "GLOBAL" ? "Global Default" : p.categoryId?.name ?? "Category"}
                  </span>
                  <span className="text-muted-foreground">
                    Notify: {p.notifyAfterDays}d • Dispose: {p.disposeAfterDays}d
                  </span>
                </div>
              ),
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Ageing &amp; Disposal Queue</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {(queueData?.items ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No ageing or disposal-eligible items.</p>
          ) : (
            (queueData?.items ?? []).map(
              (item: {
                _id: string;
                title: string;
                status: string;
                createdAt: string;
                version: number;
                disposalInfo?: { disposition: string; reason: string } | null;
              }) => (
                <div
                  key={item._id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{item.title}</span>
                      <Badge tone={item.status === "DISPOSED" ? "neutral" : "warning"}>
                        {item.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Reported: {formatDate(item.createdAt)}
                      {item.disposalInfo
                        ? ` • ${item.disposalInfo.disposition}: ${item.disposalInfo.reason}`
                        : ""}
                    </p>
                  </div>
                  {item.status !== "DISPOSED" ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Select
                        className="w-44"
                        value={dispositions[item._id] || "DONATED"}
                        onChange={(e) =>
                          setDispositions((p) => ({ ...p, [item._id]: e.target.value }))
                        }
                      >
                        {DISPOSAL_DISPOSITIONS.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </Select>
                      <Input
                        className="w-56"
                        placeholder="Approval reason..."
                        value={reasons[item._id] ?? ""}
                        onChange={(e) =>
                          setReasons((p) => ({ ...p, [item._id]: e.target.value }))
                        }
                      />
                      <Button size="sm" variant="danger" onClick={() => approveDisposal(item)}>
                        Approve Disposal
                      </Button>
                    </div>
                  ) : null}
                </div>
              ),
            )
          )}
        </CardContent>
      </Card>
    </main>
  );
}
