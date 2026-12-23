"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { loginSchema, type LoginInput } from "@/server/validators/auth";
import { useApp } from "@/components/providers/AppProviders";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";

export default function LoginPage() {
  const router = useRouter();
  const { refreshUser, toast } = useApp();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
  });

  async function submitCredentials(email: string, password: string, redirectTo?: string) {
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await signIn("credentials", {
        email,
        password,
        redirect: false,
      });
      if (!res || res.error) {
        setErrorMsg("Invalid email or password.");
        return;
      }
      const signedInUser = await refreshUser();

      if (!signedInUser) {
        setErrorMsg("Signed in, but we couldn't load your account. Please try again.");
        return;
      }

      const destination = signedInUser.forcePasswordReset
        ? "/account/security?forceReset=1"
        : (redirectTo ??
          (signedInUser.role === "ADMIN"
            ? "/admin"
            : signedInUser.role === "SECURITY"
              ? "/security"
              : "/board"));

      toast("Signed in", `Welcome (${email})`, "success");
      router.replace(destination);
      router.refresh();
    } catch {
      setErrorMsg("Unable to sign in right now.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 px-4 py-12">
      <Card>
        <CardHeader>
          <CardTitle>Sign in — LPU Lost &amp; Found</CardTitle>
          <CardDescription>
            Use your Lovely Professional University email to report items or submit claims.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={handleSubmit((data) => submitCredentials(data.email, data.password))}
            className="space-y-4"
            noValidate
          >
            {errorMsg ? (
              <div
                role="alert"
                className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200"
              >
                {errorMsg}
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="email">University Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="you@lpu.in"
                {...register("email")}
              />
              {errors.email ? (
                <p className="text-xs text-destructive">{errors.email.message}</p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Password</Label>
                <Link href="/forgot-password" className="text-xs text-primary hover:underline">
                  Forgot password?
                </Link>
              </div>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                {...register("password")}
              />
              {errors.password ? (
                <p className="text-xs text-destructive">{errors.password.message}</p>
              ) : null}
            </div>

            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Signing in..." : "Sign In"}
            </Button>
          </form>

          <p className="mt-4 text-center text-sm text-muted-foreground">
            New on campus?{" "}
            <Link href="/register" className="font-medium text-primary hover:underline">
              Create an account
            </Link>
          </p>
        </CardContent>
      </Card>

      {process.env.NEXT_PUBLIC_DEMO_MODE === "true" ? (
        <Card className="border-dashed border-primary/40 bg-secondary/40">
          <CardHeader>
            <CardTitle className="text-sm">Test Accounts (Demo Mode)</CardTitle>
            <CardDescription className="text-xs">
              Quick sign-in for seeded campus roles.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2">
            {[
              { label: "Login as Member", email: "student@lpu.in", password: "CampusUser123!" },
              { label: "Login as Security", email: "security@lpu.in", password: "CampusUser123!" },
              { label: "Login as Admin", email: "admin@lpu.in", password: "CampusUser123!" },
            ].map((acct) => (
              <Button
                key={acct.email}
                variant="outline"
                size="sm"
                disabled={loading}
                onClick={() => submitCredentials(acct.email, acct.password)}
              >
                {acct.label}
              </Button>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </main>
  );
}
