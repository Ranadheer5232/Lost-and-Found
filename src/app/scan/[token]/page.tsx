"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useApp } from "@/components/providers/AppProviders";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";

export default function MobileQrScanPage() {
  const params = useParams<{ token: string }>();
  const { user, toast } = useApp();
  const qc = useQueryClient();
  const [locker, setLocker] = useState("Vault Shelf A-1");

  const { data, isLoading, error } = useQuery({
    queryKey: ["scan-token", params.token],
    enabled: user?.role === "SECURITY" || user?.role === "ADMIN",
    queryFn: async () => {
      const res = await fetch(`/api/scan/${params.token}`);
      if (!res.ok) throw new Error("Tag not found");
      return res.json();
    },
  });

  if (user?.role !== "SECURITY" && user?.role !== "ADMIN") {
    return (
      <main className="mx-auto max-w-md px-4 py-10 text-sm text-destructive">
        Security or Admin sign-in required to scan custody tags.
      </main>
    );
  }

  async function logCustody(eventType: "RECEIVED_BY_SECURITY" | "STORED_AT_LOCATION") {
    if (!data?.item?.id) return;
    const res = await fetch(`/api/custody/${data.item.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventType,
        locationLabel: locker,
        notes: `Scanned via mobile QR tag (${eventType})`,
        newStatus: "IN_CUSTODY",
      }),
    });
    if (res.ok) {
      toast("Custody event logged", locker, "success");
      await qc.invalidateQueries({ queryKey: ["scan-token", params.token] });
    }
  }

  return (
    <main className="mx-auto max-w-md space-y-4 px-4 py-6">
      <Card>
        <CardHeader>
          <CardTitle>Mobile Custody Scanner</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Reading custody tag...</p>
          ) : error || !data?.item ? (
            <p className="text-sm text-destructive">Invalid or unknown QR tag.</p>
          ) : (
            <>
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-bold">{data.item.title}</span>
                  <Badge tone="info">{data.item.status}</Badge>
                </div>
                <p className="text-xs text-muted-foreground">{data.item.generalArea}</p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="locker">Custody Storage Location</Label>
                <Input id="locker" value={locker} onChange={(e) => setLocker(e.target.value)} />
                <div className="grid grid-cols-2 gap-2">
                  <Button size="sm" onClick={() => logCustody("RECEIVED_BY_SECURITY")}>
                    Receive
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => logCustody("STORED_AT_LOCATION")}>
                    Store at Shelf
                  </Button>
                </div>
              </div>

              <div className="space-y-2 border-t border-border pt-3">
                <p className="text-xs font-semibold">Active Claims ({data.activeClaims.length})</p>
                {data.activeClaims.map((c: { id: string; status: string; verificationScore: number }) => (
                  <Link key={c.id} href={`/security/handover/${c.id}`} className="block">
                    <Button size="sm" className="w-full">
                      Open Handover ({c.status} • {c.verificationScore}%)
                    </Button>
                  </Link>
                ))}
                <Link href={`/custody/${data.item.id}`} className="block">
                  <Button variant="outline" size="sm" className="w-full">
                    Full Custody Timeline
                  </Button>
                </Link>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
