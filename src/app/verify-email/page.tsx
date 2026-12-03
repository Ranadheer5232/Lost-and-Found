"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

function VerifyEmailInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";
  const [status, setStatus] = useState<"loading" | "ok" | "error">("loading");

  useEffect(() => {
    async function run() {
      if (!token) {
        setStatus("error");
        return;
      }
      const res = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      setStatus(res.ok ? "ok" : "error");
    }
    void run();
  }, [token]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Email Verification</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {status === "loading" ? (
          <p className="text-muted-foreground">Verifying your email...</p>
        ) : status === "ok" ? (
          <p className="text-emerald-700 dark:text-emerald-300">
            Your email has been verified. You can now continue using CampusVerify.
          </p>
        ) : (
          <p className="text-destructive">Verification token is invalid or expired.</p>
        )}
        <Link href="/login" className="block text-primary hover:underline">
          Go to Sign In
        </Link>
      </CardContent>
    </Card>
  );
}

export default function VerifyEmailPage() {
  return (
    <main className="mx-auto max-w-md px-4 py-12">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading...</p>}>
        <VerifyEmailInner />
      </Suspense>
    </main>
  );
}
