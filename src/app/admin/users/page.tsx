"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useApp } from "@/components/providers/AppProviders";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { USER_ROLES } from "@/lib/constants";

interface AdminUserRow {
  _id: string;
  email: string;
  name: string;
  role: string;
  active: boolean;
  forcePasswordReset: boolean;
}

export default function AdminUsersPage() {
  const { user, toast } = useApp();
  const qc = useQueryClient();
  const { data } = useQuery<{ users: AdminUserRow[] }>({
    queryKey: ["admin-users"],
    enabled: user?.role === "ADMIN",
    queryFn: async () => (await fetch("/api/admin/users")).json(),
  });

  if (user?.role !== "ADMIN") {
    return <main className="mx-auto max-w-4xl px-4 py-10 text-sm text-destructive">Admin access required.</main>;
  }

  async function updateUser(id: string, payload: Record<string, unknown>) {
    const res = await fetch(`/api/admin/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      toast("User updated", undefined, "success");
      await qc.invalidateQueries({ queryKey: ["admin-users"] });
    }
  }

  async function forceReset(id: string) {
    const res = await fetch(`/api/admin/users/${id}/force-reset`, { method: "POST" });
    if (res.ok) {
      toast("Password reset triggered", "Active sessions invalidated.", "success");
      await qc.invalidateQueries({ queryKey: ["admin-users"] });
    }
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <h1 className="text-2xl font-bold tracking-tight">User Management</h1>
      <Card>
        <CardHeader><CardTitle>Campus Accounts</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {(data?.users ?? []).map((u) => (
            <div key={u._id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm">
              <div>
                <p className="font-semibold">{u.name} <span className="font-normal text-muted-foreground">({u.email})</span></p>
                <div className="mt-1 flex gap-1.5">
                  <Badge tone={u.active ? "success" : "danger"}>{u.active ? "Active" : "Suspended"}</Badge>
                  {u.forcePasswordReset ? <Badge tone="warning">Reset Required</Badge> : null}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  className="w-36"
                  value={u.role}
                  onChange={(e) => updateUser(u._id, { role: e.target.value })}
                >
                  {USER_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                </Select>
                <Button variant="outline" size="sm" onClick={() => updateUser(u._id, { active: !u.active })}>
                  {u.active ? "Suspend" : "Activate"}
                </Button>
                <Button variant="outline" size="sm" onClick={() => forceReset(u._id)}>
                  Force Password Reset
                </Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </main>
  );
}
