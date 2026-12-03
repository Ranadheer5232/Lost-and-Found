"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useApp } from "@/components/providers/AppProviders";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface SecurityClaimRow {
  id: string;
  itemId: string;
  claimantId: string;
  status: string;
  verificationScore: number;
  attemptCount: number;
  lockedOut: boolean;
  flaggedForSecurityReview: boolean;
  version: number;
  item: { title: string; generalArea: string; status: string } | null;
}

export default function SecurityClaimsPage() {
  const { user, toast } = useApp();
  const qc = useQueryClient();
  const [notes, setNotes] = useState<Record<string, string>>({});

  const { data, isLoading } = useQuery<{ claims: SecurityClaimRow[] }>({
    queryKey: ["security-claims"],
    enabled: user?.role === "SECURITY" || user?.role === "ADMIN",
    queryFn: async () => (await fetch("/api/claims")).json(),
  });

  if (user?.role !== "SECURITY" && user?.role !== "ADMIN") {
    return (
      <main className="mx-auto max-w-4xl px-4 py-10 text-sm text-destructive">
        Security or Admin role required.
      </main>
    );
  }

  async function handleReview(claim: SecurityClaimRow, decision: "APPROVE" | "REJECT") {
    const res = await fetch(`/api/claims/${claim.id}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        decision,
        reviewNotes: notes[claim.id] || `Manual security review: ${decision}`,
        version: claim.version,
      }),
    });
    if (res.ok) {
      toast(`Claim ${decision.toLowerCase()}d`, undefined, "success");
      await qc.invalidateQueries({ queryKey: ["security-claims"] });
    } else {
      const err = await res.json();
      toast("Review failed", err?.error?.message, "error");
    }
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Claims Verification Queue</h1>
          <p className="text-sm text-muted-foreground">
            Review borderline or locked-out ownership verification claims and schedule handovers.
          </p>
        </div>
        <Link href="/security">
          <Button variant="outline" size="sm">Back to Security Desk</Button>
        </Link>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading claims...</p>
      ) : !data?.claims?.length ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            No claims in queue.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {data.claims.map((c) => (
            <Card key={c.id}>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle>{c.item?.title ?? c.itemId}</CardTitle>
                  <div className="flex items-center gap-2">
                    <Badge tone={c.status === "VERIFICATION_PASSED" ? "success" : c.lockedOut ? "danger" : "warning"}>
                      {c.status}
                    </Badge>
                    <Badge tone="neutral">Score: {c.verificationScore}%</Badge>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p className="text-muted-foreground">
                  Attempts: {c.attemptCount}/3 • Locked: {c.lockedOut ? "Yes" : "No"} • Area:{" "}
                  {c.item?.generalArea}
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/items/${c.itemId}`}>
                    <Button variant="outline" size="sm">Inspect Private Details</Button>
                  </Link>
                  {["SUBMITTED", "NEEDS_REVIEW"].includes(c.status) ? (
                    <>
                      <Input
                        className="max-w-xs"
                        placeholder="Security review note..."
                        value={notes[c.id] ?? ""}
                        onChange={(e) => setNotes((p) => ({ ...p, [c.id]: e.target.value }))}
                      />
                      <Button size="sm" onClick={() => handleReview(c, "APPROVE")}>
                        Approve
                      </Button>
                      <Button variant="danger" size="sm" onClick={() => handleReview(c, "REJECT")}>
                        Reject
                      </Button>
                    </>
                  ) : null}
                  {["VERIFICATION_PASSED", "HANDOVER_SCHEDULED"].includes(c.status) ? (
                    <Link href={`/security/handover/${c.id}`}>
                      <Button size="sm">Run Handover Wizard</Button>
                    </Link>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </main>
  );
}
