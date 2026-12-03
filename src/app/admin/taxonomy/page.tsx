"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useApp } from "@/components/providers/AppProviders";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";

export default function AdminTaxonomyPage() {
  const { user, toast } = useApp();
  const qc = useQueryClient();

  const [catName, setCatName] = useState("");
  const [catSlug, setCatSlug] = useState("");
  const [sensitiveTerms, setSensitiveTerms] = useState("");

  const [locName, setLocName] = useState("");
  const [locCode, setLocCode] = useState("");
  const [building, setBuilding] = useState("");
  const [zone, setZone] = useState("");
  const [publicAreaLabel, setPublicAreaLabel] = useState("");

  const { data: catData } = useQuery({
    queryKey: ["categories"],
    queryFn: async () => (await fetch("/api/categories?all=true")).json(),
  });
  const { data: locData } = useQuery({
    queryKey: ["locations"],
    queryFn: async () => (await fetch("/api/locations?all=true")).json(),
  });

  if (user?.role !== "ADMIN") {
    return (
      <main className="mx-auto max-w-4xl px-4 py-8 text-sm text-destructive">
        Admin access required.
      </main>
    );
  }

  async function createCategory(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: catName,
        slug: catSlug,
        sensitiveTerms: sensitiveTerms
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      }),
    });
    if (res.ok) {
      setCatName("");
      setCatSlug("");
      setSensitiveTerms("");
      await qc.invalidateQueries({ queryKey: ["categories"] });
      toast("Category added", undefined, "success");
    }
  }

  async function createLocation(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/locations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: locName,
        code: locCode,
        building,
        zone,
        publicAreaLabel,
      }),
    });
    if (res.ok) {
      setLocName("");
      setLocCode("");
      setBuilding("");
      setZone("");
      setPublicAreaLabel("");
      await qc.invalidateQueries({ queryKey: ["locations"] });
      toast("Campus location added", undefined, "success");
    }
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <h1 className="text-2xl font-bold tracking-tight">Categories &amp; Campus Locations</h1>
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Categories</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={createCategory} className="space-y-2">
              <Label htmlFor="catName">Name</Label>
              <Input id="catName" value={catName} onChange={(e) => setCatName(e.target.value)} required />
              <Label htmlFor="catSlug">Slug</Label>
              <Input id="catSlug" value={catSlug} onChange={(e) => setCatSlug(e.target.value)} required placeholder="electronics" />
              <Label htmlFor="terms">Sensitive Redaction Terms (comma separated)</Label>
              <Input id="terms" value={sensitiveTerms} onChange={(e) => setSensitiveTerms(e.target.value)} placeholder="imei, passcode" />
              <Button type="submit" size="sm">Add Category</Button>
            </form>
            <ul className="divide-y divide-border text-sm">
              {(catData?.categories ?? []).map((c: { _id: string; name: string; slug: string }) => (
                <li key={c._id} className="flex justify-between py-2">
                  <span>{c.name}</span>
                  <code className="text-xs text-muted-foreground">{c.slug}</code>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Campus Locations</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={createLocation} className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label htmlFor="locName">Name</Label>
                  <Input id="locName" value={locName} onChange={(e) => setLocName(e.target.value)} required />
                </div>
                <div>
                  <Label htmlFor="locCode">Code</Label>
                  <Input id="locCode" value={locCode} onChange={(e) => setLocCode(e.target.value)} required placeholder="LIB-2F" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label htmlFor="building">Building</Label>
                  <Input id="building" value={building} onChange={(e) => setBuilding(e.target.value)} required />
                </div>
                <div>
                  <Label htmlFor="zone">Zone</Label>
                  <Input id="zone" value={zone} onChange={(e) => setZone(e.target.value)} required />
                </div>
              </div>
              <Label htmlFor="pubArea">Public Area Label (redacted)</Label>
              <Input id="pubArea" value={publicAreaLabel} onChange={(e) => setPublicAreaLabel(e.target.value)} required />
              <Button type="submit" size="sm">Add Location</Button>
            </form>
            <ul className="divide-y divide-border text-sm">
              {(locData?.locations ?? []).map(
                (l: { _id: string; name: string; zone: string; publicAreaLabel: string }) => (
                  <li key={l._id} className="py-2">
                    <p className="font-medium">{l.name}</p>
                    <p className="text-xs text-muted-foreground">
                      Zone: {l.zone} • Public: {l.publicAreaLabel}
                    </p>
                  </li>
                ),
              )}
            </ul>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
