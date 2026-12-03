"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/components/providers/AppProviders";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatDateTime } from "@/lib/utils";

export default function AdminAuditPage() {
  const { user } = useApp();
  const [actionFilter, setActionFilter] = useState("");
  const { data } = useQuery({
    queryKey: ["admin-audit", actionFilter],
    enabled: user?.role === "ADMIN",
    queryFn: async () => {
      const sp = new URLSearchParams();
      if (actionFilter) sp.set("action", actionFilter);
      return (await fetch(`/api/admin/audit-logs?${sp.toString()}`)).json();
    },
  });

  if (user?.role !== "ADMIN") {
    return <main className="mx-auto max-w-4xl px-4 py-10 text-sm text-destructive">Admin access required.</main>;
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Audit Logs</h1>
        <Input
          className="max-w-xs"
          placeholder="Exact action filter (e.g. HANDOVER_COMPLETED)"
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
        />
      </div>
      <Card>
        <CardHeader><CardTitle>Sensitive Action Trail</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th className="py-2 pr-3">Timestamp</th>
                <th className="py-2 pr-3">Action</th>
                <th className="py-2 pr-3">Actor Role</th>
                <th className="py-2 pr-3">Target</th>
                <th className="py-2">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(data?.logs ?? []).map(
                (log: {
                  _id: string;
                  createdAt: string;
                  action: string;
                  actorRole: string;
                  targetType: string;
                  targetId?: string;
                  ip?: string;
                }) => (
                  <tr key={log._id}>
                    <td className="py-2 pr-3 text-xs text-muted-foreground">{formatDateTime(log.createdAt)}</td>
                    <td className="py-2 pr-3 font-mono text-xs">{log.action}</td>
                    <td className="py-2 pr-3"><Badge tone="neutral">{log.actorRole}</Badge></td>
                    <td className="py-2 pr-3 text-xs">{log.targetType} {log.targetId ? `(${log.targetId})` : ""}</td>
                    <td className="py-2 text-xs text-muted-foreground">{log.ip ?? "—"}</td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </main>
  );
}
