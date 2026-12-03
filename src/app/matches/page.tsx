"use client";

import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface MatchRow {
  id: string;
  score: number;
  strategy: string;
  status: string;
  isFinder?: boolean;
  isLostReporter?: boolean;
  canClaim?: boolean;
  explanations: string[];
  breakdown: {
    text: number;
    semantic: number;
    category: number;
    attributes: number;
    location: number;
    time: number;
    imagePHash: number;
  };
  lostItem: { id: string; title: string; generalArea: string };
  foundItem: {
    id: string;
    title: string;
    redactedDescription: string;
    generalArea: string;
    blurredImageUrls: string[];
  };
}

export default function MatchesPage() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery<{ matches: MatchRow[] }>({
    queryKey: ["matches"],
    queryFn: async () => {
      const res = await fetch("/api/matches");
      if (!res.ok) throw new Error("Sign in required");
      return res.json();
    },
  });

  async function dismissMatch(id: string) {
    await fetch(`/api/matches/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "DISMISSED" }),
    });
    await qc.invalidateQueries({ queryKey: ["matches"] });
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Match Suggestions</h1>
        <p className="text-sm text-muted-foreground">
          Automated public-field match candidates between lost and found reports. Private details remain hidden until ownership verification.
        </p>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Evaluating matches...</p>
      ) : error ? (
        <p className="text-sm text-destructive">Sign in to view match suggestions.</p>
      ) : !data?.matches?.length ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            No match suggestions above threshold yet.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {data.matches.map((m) => (
            <Card key={m.id}>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge tone={m.score >= 70 ? "success" : "info"}>
                      {m.score}% Match ({m.strategy})
                    </Badge>
                    <Badge tone="neutral">{m.status}</Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {m.isFinder ? (
                      <Badge tone="info">Your found report — awaiting owner claim</Badge>
                    ) : null}
                    {!m.isFinder ? (
                      <Button variant="ghost" size="sm" onClick={() => dismissMatch(m.id)}>
                        Dismiss
                      </Button>
                    ) : null}
                    {m.canClaim !== false && !m.isFinder ? (
                      <Link href={`/items/${m.foundItem.id}/claim`}>
                        <Button size="sm">Verify &amp; Claim</Button>
                      </Link>
                    ) : null}
                  </div>
                </div>
                <CardTitle className="pt-2">
                  Found: {m.foundItem.title} ↔ Lost: {m.lostItem.title}
                </CardTitle>
                <CardDescription>
                  Area: {m.foundItem.generalArea} • {m.foundItem.redactedDescription}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="rounded border border-border bg-muted/40 p-3">
                  <div className="mb-2 text-xs font-semibold">
                    <span>Match Score Breakdown</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {m.explanations.map((exp, i) => (
                      <Badge key={i} tone="neutral">
                        {exp}
                      </Badge>
                    ))}
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-xs text-muted-foreground sm:grid-cols-6">
                    <span>Text: {m.breakdown.text}</span>
                    <span>Semantic: {m.breakdown.semantic}</span>
                    <span>Category: {m.breakdown.category}</span>
                    <span>Attributes: {m.breakdown.attributes}</span>
                    <span>Location: {m.breakdown.location}</span>
                    <span>Time: {m.breakdown.time}</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </main>
  );
}
