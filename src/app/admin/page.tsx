"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Download } from "lucide-react";
import { useApp } from "@/components/providers/AppProviders";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { formatDate, toLocalDayBoundaryIso } from "@/lib/utils";

interface AnalyticsResponse {
  kpis: {
    totalReported: number;
    matchRatePercent: number;
    returnRatePercent: number;
    avgTimeToReturnHours: number;
    unclaimedCount: number;
    failedVerificationRatePercent: number;
  };
  charts: {
    byCategory: Array<{ name: string; count: number }>;
    byLocation: Array<{ name: string; count: number }>;
    trendOverTime: Array<{ date: string; lost: number; found: number; returned: number }>;
  };
  recentItems: Array<{
    id: string;
    type: string;
    status: string;
    title: string;
    category: string;
    zone: string;
    createdAt: string;
  }>;
}

export default function AdminDashboardPage() {
  const { user } = useApp();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [tableFilter, setTableFilter] = useState("");

  const fromIso = from ? toLocalDayBoundaryIso(from, false) : undefined;
  const toIso = to ? toLocalDayBoundaryIso(to, true) : undefined;

  const { data, isLoading } = useQuery<AnalyticsResponse>({
    queryKey: ["admin-analytics", fromIso ?? "", toIso ?? ""],
    enabled: user?.role === "ADMIN",
    queryFn: async () => {
      const sp = new URLSearchParams();
      if (fromIso) sp.set("from", fromIso);
      if (toIso) sp.set("to", toIso);
      const res = await fetch(`/api/admin/analytics?${sp.toString()}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load analytics");
      return res.json();
    },
  });

  if (user?.role !== "ADMIN") {
    return (
      <main className="mx-auto max-w-4xl px-4 py-10 text-sm text-destructive">
        Admin access required.
      </main>
    );
  }

  const filteredItems = (data?.recentItems ?? []).filter(
    (item) =>
      !tableFilter ||
      item.title.toLowerCase().includes(tableFilter.toLowerCase()) ||
      item.status.toLowerCase().includes(tableFilter.toLowerCase()),
  );

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Admin Operations &amp; Analytics</h1>
          <p className="text-sm text-muted-foreground">
            Campus recovery metrics, verification health, and governance tools.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/taxonomy"><Button variant="outline" size="sm">Taxonomy</Button></Link>
          <Link href="/admin/ageing"><Button variant="outline" size="sm">Ageing &amp; Disposal</Button></Link>
          <Link href="/admin/users"><Button variant="outline" size="sm">Users</Button></Link>
          <Link href="/admin/audit"><Button variant="outline" size="sm">Audit Logs</Button></Link>
          <Link href="/admin/system"><Button variant="outline" size="sm">System Ops</Button></Link>
          <a
            href={`/api/admin/export/csv${fromIso || toIso ? `?${new URLSearchParams({ ...(fromIso ? { from: fromIso } : {}), ...(toIso ? { to: toIso } : {}) }).toString()}` : ""}`}
          >
            <Button size="sm">
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
          </a>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-card p-3">
        <div>
          <Label htmlFor="kpi-from">From</Label>
          <Input id="kpi-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="kpi-to">To</Label>
          <Input id="kpi-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        {from || to ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setFrom("");
              setTo("");
            }}
          >
            Clear Dates
          </Button>
        ) : null}
      </div>

      {isLoading || !data ? (
        <p className="text-sm text-muted-foreground">Loading analytics...</p>
      ) : (
        <>
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
            <Card><CardHeader><CardTitle className="text-xs text-muted-foreground">Total Reported</CardTitle></CardHeader><CardContent><p className="text-2xl font-bold">{data.kpis.totalReported}</p></CardContent></Card>
            <Card><CardHeader><CardTitle className="text-xs text-muted-foreground">Match Rate</CardTitle></CardHeader><CardContent><p className="text-2xl font-bold">{data.kpis.matchRatePercent}%</p></CardContent></Card>
            <Card><CardHeader><CardTitle className="text-xs text-muted-foreground">Return Rate</CardTitle></CardHeader><CardContent><p className="text-2xl font-bold">{data.kpis.returnRatePercent}%</p></CardContent></Card>
            <Card><CardHeader><CardTitle className="text-xs text-muted-foreground">Avg Time to Return</CardTitle></CardHeader><CardContent><p className="text-2xl font-bold">{data.kpis.avgTimeToReturnHours}h</p></CardContent></Card>
            <Card><CardHeader><CardTitle className="text-xs text-muted-foreground">Unclaimed Open</CardTitle></CardHeader><CardContent><p className="text-2xl font-bold">{data.kpis.unclaimedCount}</p></CardContent></Card>
            <Card><CardHeader><CardTitle className="text-xs text-muted-foreground">Failed Verif. Rate</CardTitle></CardHeader><CardContent><p className="text-2xl font-bold">{data.kpis.failedVerificationRatePercent}%</p></CardContent></Card>
          </section>

          <section className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>Items by Category</CardTitle></CardHeader>
              <CardContent className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.byCategory}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" fontSize={12} />
                    <YAxis allowDecimals={false} fontSize={12} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle>Items by Campus Zone</CardTitle></CardHeader>
              <CardContent className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.byLocation}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" fontSize={12} />
                    <YAxis allowDecimals={false} fontSize={12} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#0d9488" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </section>

          <Card>
            <CardHeader><CardTitle>Reporting &amp; Recovery Trend</CardTitle></CardHeader>
            <CardContent className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.charts.trendOverTime}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="date" fontSize={12} />
                  <YAxis allowDecimals={false} fontSize={12} />
                  <Tooltip />
                  <Line type="monotone" dataKey="found" stroke="#2563eb" strokeWidth={2} />
                  <Line type="monotone" dataKey="lost" stroke="#f59e0b" strokeWidth={2} />
                  <Line type="monotone" dataKey="returned" stroke="#10b981" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-3">
              <CardTitle>Recent Reports</CardTitle>
              <Input
                className="max-w-xs"
                placeholder="Filter by title or status..."
                value={tableFilter}
                onChange={(e) => setTableFilter(e.target.value)}
              />
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs text-muted-foreground">
                    <th className="py-2 pr-3">Title</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Category</th>
                    <th className="py-2 pr-3">Zone</th>
                    <th className="py-2">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-sm text-muted-foreground">
                        No reports match the selected date range or filter.
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((item) => (
                      <tr key={item.id}>
                        <td className="py-2 pr-3 font-medium">
                          <Link href={`/items/${item.id}`} className="hover:underline">
                            {item.title}
                          </Link>
                        </td>
                        <td className="py-2 pr-3"><Badge tone={item.type === "FOUND" ? "info" : "warning"}>{item.type}</Badge></td>
                        <td className="py-2 pr-3"><Badge tone="neutral">{item.status}</Badge></td>
                        <td className="py-2 pr-3">{item.category}</td>
                        <td className="py-2 pr-3">{item.zone}</td>
                        <td className="py-2 text-xs text-muted-foreground">{formatDate(item.createdAt)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </>
      )}
    </main>
  );
}
