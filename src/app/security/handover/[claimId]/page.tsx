"use client";

import { useParams } from "next/navigation";
import { useRef, useState } from "react";
import { useApp } from "@/components/providers/AppProviders";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";

export default function HandoverWizardPage() {
  const params = useParams<{ claimId: string }>();
  const { user, toast } = useApp();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [hasSignature, setHasSignature] = useState(false);

  const [otpStarted, setOtpStarted] = useState(false);
  const [otp, setOtp] = useState("");
  const [idCheckNote, setIdCheckNote] = useState("");
  const [proofUrl, setProofUrl] = useState<string | null>(null);
  const [custodyHash, setCustodyHash] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (user?.role !== "SECURITY" && user?.role !== "ADMIN") {
    return (
      <main className="mx-auto max-w-2xl px-4 py-10 text-sm text-destructive">
        Security or Admin role required.
      </main>
    );
  }

  async function startHandover() {
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await fetch(`/api/handovers/${params.claimId}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idempotencyKey: `start-${params.claimId}-${Date.now()}` }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json?.error?.message || "Failed to start handover");
        return;
      }
      setOtpStarted(true);
      toast("OTP sent to claimant", "Ask the claimant for their 6-digit code.", "success");
    } finally {
      setLoading(false);
    }
  }

  function startStroke(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.beginPath();
    ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#0f172a";
    setDrawing(true);
  }

  function moveStroke(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
    ctx.stroke();
    setHasSignature(true);
  }

  function endStroke() {
    setDrawing(false);
  }

  function clearCanvas() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    setHasSignature(false);
  }

  async function completeHandover(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const canvas = canvasRef.current;
    if (!canvas || !hasSignature) {
      setErrorMsg("Claimant signature is required on the pad.");
      return;
    }

    setLoading(true);
    try {
      const signatureDataUrl = canvas.toDataURL("image/png");
      const res = await fetch(`/api/handovers/${params.claimId}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          otp,
          signatureDataUrl,
          idCheckNote: idCheckNote || undefined,
          idempotencyKey: `complete-${params.claimId}-${otp}`,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json?.error?.message || "Handover failed");
        return;
      }
      setProofUrl(json.proofUrl);
      setCustodyHash(json.custodyHeadHash);
      toast("Handover completed", "Official PDF custody receipt generated.", "success");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-2xl space-y-6 px-4 py-8">
      <Card>
        <CardHeader>
          <CardTitle>Security-Supervised Handover Wizard</CardTitle>
          <CardDescription>
            Issue a 6-digit OTP to the verified claimant, verify it in person, and capture a signature.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {errorMsg ? (
            <div role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              {errorMsg}
            </div>
          ) : null}

          <div className="flex items-center justify-between rounded-lg border border-border p-3">
            <div className="text-sm">
              <p className="font-medium">Step 1: Dispatch 6-Digit OTP</p>
              <p className="text-xs text-muted-foreground">
                Single-use, 10-minute expiry, delivered in-app to the claimant.
              </p>
            </div>
            <Button onClick={startHandover} disabled={loading}>
              {otpStarted ? "Resend OTP" : "Start Handover & Send OTP"}
            </Button>
          </div>

          {proofUrl ? (
            <div className="space-y-3 rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-100">
              <p className="font-semibold">Handover Complete!</p>
              <p className="break-all text-xs">Custody Head Hash: {custodyHash}</p>
              <a href={proofUrl} target="_blank" rel="noreferrer">
                <Button size="sm">Download Signed Handover Proof (PDF)</Button>
              </a>
            </div>
          ) : (
            <form onSubmit={completeHandover} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="otp">Step 2: Claimant 6-Digit OTP</Label>
                <Input
                  id="otp"
                  required
                  maxLength={6}
                  placeholder="123456"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="idCheckNote">Campus ID Check Note (optional)</Label>
                <Input
                  id="idCheckNote"
                  placeholder="Verified Campus ID #..."
                  value={idCheckNote}
                  onChange={(e) => setIdCheckNote(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Step 3: Claimant Signature Pad</Label>
                  <Button type="button" variant="ghost" size="sm" onClick={clearCanvas}>
                    Clear
                  </Button>
                </div>
                <canvas
                  ref={canvasRef}
                  width={520}
                  height={160}
                  onPointerDown={startStroke}
                  onPointerMove={moveStroke}
                  onPointerUp={endStroke}
                  onPointerLeave={endStroke}
                  className="w-full touch-none rounded-md border border-input bg-white"
                />
              </div>

              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? "Completing..." : "Verify OTP & Complete Handover"}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
