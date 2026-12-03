"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { signOut } from "next-auth/react";
import { changePasswordSchema, type ChangePasswordInput } from "@/server/validators/auth";
import { useApp } from "@/components/providers/AppProviders";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";

export default function AccountSecurityPage() {
  const { user, toast } = useApp();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
  });

  async function onSubmit(data: ChangePasswordInput) {
    setErrorMsg(null);
    const res = await fetch("/api/auth/change-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const json = await res.json();
    if (!res.ok) {
      setErrorMsg(json?.error?.message || "Could not update password.");
      return;
    }
    reset();
    toast("Password changed", "Signing out to refresh your session.", "success");
    await signOut({ callbackUrl: "/login" });
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <Card>
        <CardHeader>
          <CardTitle>Account Security</CardTitle>
          <CardDescription>
            {user
              ? `Signed in as ${user.email} (${user.role}). Changing your password invalidates all existing sessions.`
              : "Sign in to manage your account security settings."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!user ? (
            <p className="text-sm text-muted-foreground">Authentication required.</p>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
              {errorMsg ? (
                <div role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
                  {errorMsg}
                </div>
              ) : null}
              <div className="space-y-1.5">
                <Label htmlFor="currentPassword">Current Password</Label>
                <Input id="currentPassword" type="password" {...register("currentPassword")} />
                {errors.currentPassword ? (
                  <p className="text-xs text-destructive">{errors.currentPassword.message}</p>
                ) : null}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="newPassword">New Password</Label>
                <Input id="newPassword" type="password" {...register("newPassword")} />
                {errors.newPassword ? (
                  <p className="text-xs text-destructive">{errors.newPassword.message}</p>
                ) : null}
              </div>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? "Updating..." : "Change Password"}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
