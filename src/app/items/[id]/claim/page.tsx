"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useApp } from "@/components/providers/AppProviders";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";

interface QuestionPrompt {
  questionId: string;
  prompt: string;
}

interface ClaimResult {
  outcome: string;
  totalScore: number;
  attemptNumber: number;
  remainingAttempts: number;
  lockedOut: boolean;
  claim: { _id: string; status: string };
}

export default function ClaimVerificationPage() {
  const params = useParams<{ id: string }>();
  const { user, toast, liveOtpByLink } = useApp();
  const qc = useQueryClient();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<ClaimResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const {
    data: qData,
    isLoading,
    isError: questionsError,
    error: questionsErrObj,
  } = useQuery<{ questions: QuestionPrompt[] }>({
    queryKey: ["claim-questions", params.id],
    enabled: Boolean(user),
    retry: false,
    queryFn: async () => {
      const res = await fetch(`/api/items/${params.id}/questions`);
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || "Unable to load questions");
      return json;
    },
  });

  const { data: myClaimsData } = useQuery({
    queryKey: ["my-claims"],
    enabled: Boolean(user),
    queryFn: async () => (await fetch("/api/claims/mine")).json(),
  });

  const { data: notifData } = useQuery({
    queryKey: ["my-notifications"],
    enabled: Boolean(user),
    queryFn: async () => (await fetch("/api/notifications")).json(),
  });

  const existingClaim = (myClaimsData?.claims ?? []).find(
    (c: { itemId: string }) => c.itemId === params.id,
  );
  const savedOtpNotif = (notifData?.notifications ?? []).find(
    (n: { type: string; link?: string }) =>
      n.type === "HANDOVER_OTP" && n.link?.includes(params.id),
  );
  const activeOtpBanner = liveOtpByLink[`/items/${params.id}/claim`] ?? savedOtpNotif;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const payload = {
        answers: (qData?.questions ?? []).map((q) => ({
          questionId: q.questionId,
          answer: answers[q.questionId] ?? "",
        })),
        idempotencyKey: crypto.randomUUID(),
      };
      const res = await fetch(`/api/items/${params.id}/claims`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json?.error?.message || "Claim verification failed.");
        return;
      }
      setResult(json);
      await qc.invalidateQueries({ queryKey: ["my-claims"] });
      toast("Verification submitted", `Outcome: ${json.outcome}`, "success");
    } catch {
      setErrorMsg("Network error submitting claim.");
    } finally {
      setSubmitting(false);
    }
  }

  if (!user) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-10 text-sm text-muted-foreground">
        Please sign in to submit an ownership verification claim.
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl space-y-6 px-4 py-8">
      <Card>
        <CardHeader>
          <CardTitle>Ownership Verification Challenge</CardTitle>
          <CardDescription>
            Answer the hidden identifying questions to prove ownership. Maximum 3 attempts allowed before Security review lockout.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {existingClaim ? (
            <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-medium">Existing Claim Status</span>
                <Badge tone={existingClaim.status === "VERIFICATION_PASSED" ? "success" : "info"}>
                  {existingClaim.status}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Score: {existingClaim.verificationScore}% • Attempts: {existingClaim.attemptCount} / 3
                {existingClaim.lockedOut ? " • Locked for Security review" : ""}
              </p>
            </div>
          ) : null}

          {activeOtpBanner ? (
            <div
              role="status"
              className="rounded-lg border border-blue-300 bg-blue-50 p-3 text-sm text-blue-950 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-100"
            >
              <p className="font-semibold">{activeOtpBanner.title}</p>
              <p className="mt-1 text-xs">{activeOtpBanner.body}</p>
            </div>
          ) : null}

          {existingClaim?.status === "COMPLETED" ? (
            <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm">
              <a
                href={`/api/handovers/${existingClaim.id}/proof`}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-emerald-800 underline"
              >
                Download Signed Handover Proof (PDF)
              </a>
            </div>
          ) : null}

          {result ? (
            <div
              role="status"
              className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-100"
            >
              <p className="font-semibold">
                Outcome: {result.outcome} ({result.totalScore}%)
              </p>
              <p className="mt-1 text-xs">
                Attempt {result.attemptNumber} of 3 • Remaining attempts: {result.remainingAttempts}
              </p>
            </div>
          ) : null}

          {errorMsg ? (
            <div role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              {errorMsg}
            </div>
          ) : null}

          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading challenge questions...</p>
          ) : questionsError ? (
            <div role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              {questionsErrObj instanceof Error
                ? questionsErrObj.message
                : "This item is unavailable for claiming."}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {(qData?.questions ?? []).map((q, i) => (
                <div key={q.questionId} className="space-y-1.5">
                  <Label htmlFor={`ans-${q.questionId}`}>
                    {i + 1}. {q.prompt}
                  </Label>
                  <Input
                    id={`ans-${q.questionId}`}
                    required
                    value={answers[q.questionId] ?? ""}
                    onChange={(e) =>
                      setAnswers((prev) => ({ ...prev, [q.questionId]: e.target.value }))
                    }
                    placeholder="Enter your answer..."
                  />
                </div>
              ))}
              <Button
                type="submit"
                className="w-full"
                disabled={submitting || existingClaim?.lockedOut || existingClaim?.status === "VERIFICATION_PASSED" || existingClaim?.status === "COMPLETED"}
              >
                {submitting ? "Verifying..." : "Submit Ownership Answers"}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
