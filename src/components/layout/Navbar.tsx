"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { useState } from "react";
import {
  Menu,
  X,
  Sun,
  Moon,
  LogOut,
  Lock,
} from "lucide-react";
import { useApp } from "@/components/providers/AppProviders";
import { NotificationBell } from "@/components/layout/NotificationBell";
import { DICTIONARY } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function Navbar() {
  const { user, theme, toggleTheme, locale, refreshUser } = useApp();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const t = DICTIONARY[locale];

  const navItems: Array<{ href: string; label: string; show: boolean }> = [
    { href: "/board", label: t.board, show: true },
    { href: "/report/lost", label: t.reportLost, show: Boolean(user) },
    { href: "/report/found", label: t.reportFound, show: Boolean(user) },
    { href: "/my-reports", label: t.myReports, show: Boolean(user) },
    { href: "/matches", label: t.matches, show: Boolean(user) },
    {
      href: "/security",
      label: t.security,
      show: user?.role === "SECURITY" || user?.role === "ADMIN",
    },
    { href: "/admin", label: t.admin, show: user?.role === "ADMIN" },
  ];

  async function handleSignOut() {
    await signOut({ redirect: false });
    await refreshUser();
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-card">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4">
        <Link href="/" className="flex items-center font-semibold tracking-tight">
          <span className="text-sm font-bold">Lost &amp; Found Register</span>
        </Link>

        <nav aria-label="Main navigation" className="hidden items-center gap-1 md:flex">
          {navItems
            .filter((item) => item.show)
            .map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "rounded-md px-3 py-2 text-sm font-medium transition hover:bg-accent",
                  pathname.startsWith(item.href)
                    ? "bg-accent text-foreground"
                    : "text-muted-foreground",
                )}
              >
                {item.label}
              </Link>
            ))}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          <Button
            variant="ghost"
            size="sm"
            aria-label="Toggle color theme"
            onClick={toggleTheme}
          >
            {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </Button>

          {user ? (
            <div className="flex items-center gap-2">
              <NotificationBell />
              <Badge tone="info">{user.role}</Badge>
              <Link
                href="/account/security"
                className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-sm font-medium hover:bg-accent"
                title={t.account}
              >
                <Lock className="h-3.5 w-3.5" />
                <span>{user.name}</span>
              </Link>
              <Button variant="outline" size="sm" onClick={handleSignOut}>
                <LogOut className="h-3.5 w-3.5" />
                <span>{t.signOut}</span>
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link href="/login">
                <Button variant="outline" size="sm">
                  {t.login}
                </Button>
              </Link>
              <Link href="/register">
                <Button size="sm">{t.register}</Button>
              </Link>
            </div>
          )}
        </div>

        <button
          type="button"
          className="inline-flex items-center justify-center rounded-md p-2 md:hidden"
          aria-label="Toggle navigation menu"
          onClick={() => setMobileOpen((v) => !v)}
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen ? (
        <div className="border-t border-border bg-card px-4 py-3 md:hidden">
          <div className="flex flex-col gap-1">
            {navItems
              .filter((item) => item.show)
              .map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className="rounded-md px-3 py-2 text-sm font-medium hover:bg-accent"
                >
                  {item.label}
                </Link>
              ))}
            <div className="mt-2 flex items-center gap-2 border-t border-border pt-2">
              {user ? (
                <>
                  <Link
                    href="/account/security"
                    onClick={() => setMobileOpen(false)}
                    className="text-sm font-medium underline"
                  >
                    {t.account} ({user.role})
                  </Link>
                  <Button variant="outline" size="sm" onClick={handleSignOut}>
                    {t.signOut}
                  </Button>
                </>
              ) : (
                <>
                  <Link href="/login" onClick={() => setMobileOpen(false)}>
                    <Button variant="outline" size="sm">
                      {t.login}
                    </Button>
                  </Link>
                  <Link href="/register" onClick={() => setMobileOpen(false)}>
                    <Button size="sm">{t.register}</Button>
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </header>
  );
}
