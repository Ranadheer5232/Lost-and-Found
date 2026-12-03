"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { forgotPasswordSchema, type ForgotPasswordInput } from "@/server/validators/auth";
import { useApp } from "@/components/providers/AppProviders";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";

export default function ForgotPasswordPage() {
  const router = useRouter();
  const { toast } = useApp();
  const [requestedEmail, setRequestedEmail] = useState<string | null>(null);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
  });

  async function onSubmit(data: ForgotPasswordInput) {
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json?.error?.message || "Unable to process request.");
        return;
      }
      setRequestedEmail(data.email);
      setSubmittedMessage(json.message);
    } catch {
      setErrorMsg("Network error.");
    } finally {
      setLoading(false);
    }
  }

  async function onResetWithOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!requestedEmail) return;
    setResetError(null);
    setResetting(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: requestedEmail,
          otp: otp.trim(),
          newPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setResetError(json?.error?.message || "Invalid OTP or password policy failed.");
        return;
      }
      toast("Password updated", "Sign in with your new password.", "success");
      router.push("/login");
    } catch {
      setResetError("Network error while updating password.");
    } finally {
      setResetting(false);
    }
  }

  return (
    <main className="mx-auto max-w-md px-4 py-12">
      <Card>
        <CardHeader>
          <CardTitle>Forgot Password</CardTitle>
          <CardDescription>
            Enter your registered email to receive a 6-digit OTP and reset link (valid 30 minutes).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {submittedMessage && requestedEmail ? (
            <div className="space-y-4">
              <div
                role="status"
                className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100"
              >
                {submittedMessage}
              </div>

              <form onSubmit={onResetWithOtp} className="space-y-3 border-t border-border pt-4">
                <p className="text-sm font-semibold">Enter 6-Digit Email OTP</p>
                {resetError ? (
                  <div role="alert" className="rounded-md bg-destructive/10 p-2.5 text-xs text-destructive">
                    {resetError}
                  </div>
                ) : null}
                <div className="space-y-1">
                  <Label htmlFor="reset-otp">6-Digit OTP</Label>
                  <Input
                    id="reset-otp"
                    required
                    maxLength={6}
                    placeholder="123456"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="reset-new-pw">New Password</Label>
                  <Input
                    id="reset-new-pw"
                    type="password"
                    required
                    placeholder="Min 10 chars, upper/lower/number"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                </div>
                <Button type="submit" className="w-full" disabled={resetting}>
                  {resetting ? "Updating..." : "Verify OTP & Reset Password"}
                </Button>
              </form>

              <Link href="/login" className="block text-center text-sm text-primary hover:underline">
                Return to Sign In
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
              {errorMsg ? (
                <div role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
                  {errorMsg}
                </div>
              ) : null}
              <div className="space-y-1.5">
                <Label htmlFor="email">University Email</Label>
                <Input id="email" type="email" placeholder="you@lpu.in" {...register("email")} />
                {errors.email ? (
                  <p className="text-xs text-destructive">{errors.email.message}</p>
                ) : null}
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? "Sending OTP..." : "Send Reset OTP & Link"}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
