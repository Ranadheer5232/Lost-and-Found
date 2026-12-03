"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/utils";

interface ReporterItem {
  id: string;
  type: "LOST" | "FOUND";
  status: string;
  title: string;
  generalArea: string;
  occurredAt: string;
  category: { name: string };
}

export default function MyReportsPage() {
  const { data, isLoading, error } = useQuery<{ items: ReporterItem[] }>({
    queryKey: ["my-reports"],
    queryFn: async () => {
      const res = await fetch("/api/items/mine");
      if (!res.ok) throw new Error("Failed to load reports");
      return res.json();
    },
  });

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">My Reports</h1>
          <p className="text-sm text-muted-foreground">
            Track lost and found items you have submitted.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/report/lost">
            <Button variant="outline" size="sm">Report Lost</Button>
          </Link>
          <Link href="/report/found">
            <Button size="sm">Report Found</Button>
          </Link>
        </div>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading your reports...</p>
      ) : error ? (
        <p className="text-sm text-destructive">Sign in to view your reports.</p>
      ) : !data?.items?.length ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            You have not submitted any lost or found reports yet.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {data.items.map((item) => (
            <Card key={item.id}>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <Badge tone={item.type === "FOUND" ? "info" : "warning"}>{item.type}</Badge>
                  <Badge tone={item.status === "RETURNED" ? "success" : "neutral"}>
                    {item.status}
                  </Badge>
                </div>
                <CardTitle className="pt-2">{item.title}</CardTitle>
              </CardHeader>
              <CardContent className="flex items-center justify-between text-sm text-muted-foreground">
                <div>
                  <p>{item.category.name}</p>
                  <p>
                    {item.generalArea} • {formatDate(item.occurredAt)}
                  </p>
                </div>
                <Link href={`/items/${item.id}`}>
                  <Button variant="outline" size="sm">View</Button>
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </main>
  );
}
