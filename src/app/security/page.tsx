"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { QrCode, ShieldCheck } from "lucide-react";
import { useApp } from "@/components/providers/AppProviders";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface SecurityItemRow {
  id: string;
  title: string;
  status: string;
  locationName: string;
  generalArea: string;
  category: { name: string };
}

export default function SecurityConsolePage() {
  const { user, toast } = useApp();
  const qc = useQueryClient();
  const [vaultNote, setVaultNote] = useState<Record<string, string>>({});

  const { data, isLoading } = useQuery<{ items: SecurityItemRow[] }>({
    queryKey: ["security-items"],
    enabled: user?.role === "SECURITY" || user?.role === "ADMIN",
    queryFn: async () => (await fetch("/api/security/items")).json(),
  });

  if (user?.role !== "SECURITY" && user?.role !== "ADMIN") {
    return (
      <main className="mx-auto max-w-4xl px-4 py-10 text-sm text-destructive">
        Security or Admin role required.
      </main>
    );
  }

  async function receiveInCustody(item: SecurityItemRow) {
    const res = await fetch(`/api/custody/${item.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventType: "RECEIVED_BY_SECURITY",
        locationLabel: vaultNote[item.id] || "Central Security Vault A",
        notes: "Received and logged into campus security custody",
        newStatus: "IN_CUSTODY",
      }),
    });
    if (res.ok) {
      toast("Custody updated", `${item.title} marked IN_CUSTODY`, "success");
      await qc.invalidateQueries({ queryKey: ["security-items"] });
    }
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <ShieldCheck className="h-6 w-6 text-primary" />
            Security Custody Console
          </h1>
          <p className="text-sm text-muted-foreground">
            Intake found items into custody, inspect encrypted details, review claims, and issue QR custody tags.
          </p>
        </div>
        <Link href="/security/claims">
          <Button>Open Claims Verification Queue</Button>
        </Link>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading custody queue...</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {(data?.items ?? []).map((item) => (
            <Card key={item.id}>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <Badge tone={item.status === "IN_CUSTODY" ? "info" : item.status === "RETURNED" ? "success" : "neutral"}>
                    {item.status}
                  </Badge>
                  <span className="text-xs text-muted-foreground">{item.category.name}</span>
                </div>
                <CardTitle className="pt-1">{item.title}</CardTitle>
                <CardDescription>{item.locationName}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {item.status === "REPORTED" ? (
                  <div className="flex gap-2">
                    <Input
                      placeholder="Storage locker / shelf..."
                      value={vaultNote[item.id] ?? ""}
                      onChange={(e) => setVaultNote((p) => ({ ...p, [item.id]: e.target.value }))}
                    />
                    <Button size="sm" onClick={() => receiveInCustody(item)}>
                      Receive into Custody
                    </Button>
                  </div>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <Link href={`/items/${item.id}`}>
                    <Button variant="outline" size="sm">Inspect Details</Button>
                  </Link>
                  <Link href={`/custody/${item.id}`}>
                    <Button variant="outline" size="sm">Custody Chain</Button>
                  </Link>
                  <Link href={`/security/labels/${item.id}`}>
                    <Button variant="outline" size="sm">
                      <QrCode className="h-3.5 w-3.5" /> QR Tag
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </main>
  );
}
