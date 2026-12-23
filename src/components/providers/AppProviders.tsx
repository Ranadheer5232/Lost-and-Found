"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { UserRole } from "@/lib/constants";

export interface ClientUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  forcePasswordReset: boolean;
  locale: "en" | "es";
}

interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: "info" | "success" | "error";
}

interface LiveOtpNotice {
  title: string;
  body: string;
}

interface AppContextValue {
  user: ClientUser | null;
  refreshUser: () => Promise<ClientUser | null>;
  toast: (title: string, description?: string, tone?: "info" | "success" | "error") => void;
  liveOtpByLink: Record<string, LiveOtpNotice>;
  setLiveOtp: (link: string, notice: LiveOtpNotice) => void;
  theme: "light" | "dark";
  toggleTheme: () => void;
  locale: "en" | "es";
  setLocale: (loc: "en" | "es") => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProviders");
  return ctx;
}

export function AppProviders({
  children,
  initialUser,
}: {
  children: React.ReactNode;
  initialUser: ClientUser | null;
}) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 15_000, retry: 1 },
        },
      }),
  );
  const [user, setUser] = useState<ClientUser | null>(initialUser);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [liveOtpByLink, setLiveOtpByLink] = useState<Record<string, LiveOtpNotice>>({});
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [locale, setLocaleState] = useState<"en" | "es">(initialUser?.locale ?? "en");

  const setLiveOtp = useCallback((link: string, notice: LiveOtpNotice) => {
    setLiveOtpByLink((prev) => ({ ...prev, [link]: notice }));
  }, []);

  useEffect(() => {
    const saved = typeof window !== "undefined" ? localStorage.getItem("cv-theme") : null;
    if (saved === "dark") {
      setTheme("dark");
      document.documentElement.classList.add("dark");
    }
    const savedLoc = typeof window !== "undefined" ? localStorage.getItem("cv-locale") : null;
    if (savedLoc === "es" || savedLoc === "en") {
      setLocaleState(savedLoc);
    }
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "light" ? "dark" : "light";
      if (next === "dark") document.documentElement.classList.add("dark");
      else document.documentElement.classList.remove("dark");
      localStorage.setItem("cv-theme", next);
      return next;
    });
  }, []);

  const setLocale = useCallback((loc: "en" | "es") => {
    setLocaleState(loc);
    localStorage.setItem("cv-locale", loc);
  }, []);

  const refreshUser = useCallback(async (): Promise<ClientUser | null> => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        const nextUser = (data.user ?? null) as ClientUser | null;
        setUser(nextUser);
        return nextUser;
      }
    } catch {
      // ignore transient network errors
    }
    return null;
  }, []);

  const toast = useCallback(
    (title: string, description?: string, tone: "info" | "success" | "error" = "info") => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      setToasts((prev) => [...prev, { id, title, description, tone }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    [],
  );

  return (
    <QueryClientProvider client={queryClient}>
      <AppContext.Provider
        value={{
          user,
          refreshUser,
          toast,
          liveOtpByLink,
          setLiveOtp,
          theme,
          toggleTheme,
          locale,
          setLocale,
        }}
      >
        {children}
        <div
          aria-live="polite"
          className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              role="status"
              className={`pointer-events-auto rounded-lg border p-3 shadow-lg ${
                t.tone === "error"
                  ? "border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100"
                  : t.tone === "success"
                    ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100"
                    : "border-border bg-card text-card-foreground"
              }`}
            >
              <p className="text-sm font-semibold">{t.title}</p>
              {t.description ? <p className="mt-0.5 text-xs opacity-90">{t.description}</p> : null}
            </div>
          ))}
        </div>
      </AppContext.Provider>
    </QueryClientProvider>
  );
}
