"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { useApp } from "@/components/providers/AppProviders";
import { DICTIONARY } from "@/lib/i18n";
import { formatDateTime } from "@/lib/utils";

interface NotifRow {
  _id: string;
  type: string;
  title: string;
  body: string;
  link?: string;
  readAt?: string | null;
  createdAt: string;
}

export function NotificationBell() {
  const { user, locale, toast, setLiveOtp } = useApp();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const t = DICTIONARY[locale];

  const { data } = useQuery<{ notifications: NotifRow[]; unreadCount: number }>({
    queryKey: ["my-notifications"],
    enabled: Boolean(user),
    queryFn: async () => (await fetch("/api/notifications")).json(),
  });

  useEffect(() => {
    if (!user) return;
    const es = new EventSource("/api/events/stream");
    es.addEventListener("notification", (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data) as {
          type?: string;
          title?: string;
          body?: string;
          link?: string;
        };
        if (parsed.type === "HANDOVER_OTP" && parsed.link && parsed.body) {
          setLiveOtp(parsed.link, {
            title: parsed.title || "Your Handover OTP Code",
            body: parsed.body,
          });
        }
        toast(parsed.title || "Notification", parsed.body, "info");
        void qc.invalidateQueries({ queryKey: ["my-notifications"] });
      } catch {
        // ignore parse error
      }
    });
    return () => {
      es.close();
    };
  }, [user, qc, toast, setLiveOtp]);

  if (!user) return null;

  const unread = data?.unreadCount ?? 0;

  async function markAllRead() {
    await fetch("/api/notifications", { method: "PATCH" });
    await qc.invalidateQueries({ queryKey: ["my-notifications"] });
  }

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={t.notifications}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-md hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Bell className="h-4 w-4" />
        {unread > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
            {unread}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label={t.notifications}
          className="absolute right-0 z-50 mt-2 w-80 rounded-xl border border-border bg-card p-3 shadow-xl"
        >
          <div className="mb-2 flex items-center justify-between border-b border-border pb-2">
            <span className="text-sm font-semibold">{t.notifications}</span>
            {unread > 0 ? (
              <button
                type="button"
                onClick={markAllRead}
                className="text-xs text-primary hover:underline"
              >
                {t.markAllRead}
              </button>
            ) : null}
          </div>
          <div className="max-h-72 space-y-2 overflow-y-auto">
            {!(data?.notifications ?? []).length ? (
              <p className="py-4 text-center text-xs text-muted-foreground">{t.noNotifications}</p>
            ) : (
              (data?.notifications ?? []).map((n) => (
                <Link
                  key={n._id}
                  href={n.link || "/my-reports"}
                  onClick={() => setOpen(false)}
                  className={`block rounded-lg border p-2 text-xs transition hover:bg-accent ${
                    n.readAt ? "border-border opacity-80" : "border-primary/40 bg-primary/5"
                  }`}
                >
                  <p className="font-semibold">{n.title}</p>
                  <p className="mt-0.5 text-muted-foreground">{n.body}</p>
                  <p className="mt-1 text-[10px] text-muted-foreground">
                    {formatDateTime(n.createdAt)}
                  </p>
                </Link>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
