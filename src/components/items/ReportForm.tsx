"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, Upload, ShieldAlert } from "lucide-react";
import { useApp } from "@/components/providers/AppProviders";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import type { ItemType } from "@/lib/constants";

interface CategoryOption {
  _id: string;
  name: string;
}

interface LocationOption {
  _id: string;
  name: string;
  building: string;
  zone: string;
}

interface UploadedImageMeta {
  originalKey: string;
  thumbKey: string;
  blurredKey: string;
  pHash: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
}

interface QuestionDraft {
  prompt: string;
  expectedAnswer: string;
  tolerance: "FUZZY" | "EXACT";
}

export function ReportForm({ reportType }: { reportType: ItemType }) {
  const router = useRouter();
  const { user, toast } = useApp();
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [locations, setLocations] = useState<LocationOption[]>([]);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [customLocation, setCustomLocation] = useState("");
  const [occurredAt, setOccurredAt] = useState(() => new Date().toISOString().slice(0, 16));
  const [color, setColor] = useState("");
  const [brand, setBrand] = useState("");
  const [size, setSize] = useState("");
  const [marks, setMarks] = useState("");

  const [images, setImages] = useState<UploadedImageMeta[]>([]);
  const [uploading, setUploading] = useState(false);

  // Found-only private fields
  const [serialNumber, setSerialNumber] = useState("");
  const [wallpaper, setWallpaper] = useState("");
  const [contents, setContents] = useState("");
  const [scratches, setScratches] = useState("");
  const [engraving, setEngraving] = useState("");
  const [exactSpot, setExactSpot] = useState("");
  const [questions, setQuestions] = useState<QuestionDraft[]>([
    { prompt: "", expectedAnswer: "", tolerance: "FUZZY" },
    { prompt: "", expectedAnswer: "", tolerance: "FUZZY" },
  ]);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    async function loadTaxonomy() {
      const [catRes, locRes] = await Promise.all([
        fetch("/api/categories"),
        fetch("/api/locations"),
      ]);
      if (catRes.ok) {
        const d = await catRes.json();
        setCategories(d.categories ?? []);
        if (d.categories?.[0]?._id) setCategoryId(d.categories[0]._id);
      }
      if (locRes.ok) {
        const d = await locRes.json();
        const locs = d.locations ?? [];
        setLocations(locs);
        if (locs[0]?._id) {
          setLocationId(locs[0]._id);
        } else {
          setLocationId("__OTHER__");
        }
      }
    }
    void loadTaxonomy();
  }, []);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    if (images.length + fileList.length > 5) {
      setErrorMsg("Maximum 5 images allowed per item.");
      return;
    }

    setUploading(true);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      Array.from(fileList).forEach((f) => fd.append("files", f));
      const res = await fetch("/api/uploads", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json?.error?.message || "Image upload failed.");
        return;
      }
      setImages((prev) => [...prev, ...(json.images ?? [])]);
      toast("Images processed", "EXIF stripped and blurred variants created.", "success");
    } catch {
      setErrorMsg("Upload failed.");
    } finally {
      setUploading(false);
    }
  }

  function addQuestion() {
    if (questions.length >= 5) return;
    setQuestions((prev) => [...prev, { prompt: "", expectedAnswer: "", tolerance: "FUZZY" }]);
  }

  function removeQuestion(idx: number) {
    if (questions.length <= 2) return;
    setQuestions((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const isManualLocation = !locationId || locationId === "__OTHER__";
      const payload: Record<string, unknown> = {
        type: reportType,
        title,
        description,
        categoryId,
        ...(isManualLocation
          ? { customLocation: customLocation.trim() }
          : { locationId }),
        occurredAt: new Date(occurredAt).toISOString(),
        images,
        attributes: {
          color: color || undefined,
          brand: brand || undefined,
          size: size || undefined,
          marks: marks || undefined,
        },
      };

      if (reportType === "FOUND") {
        payload.privateDetails = {
          serialNumber: serialNumber || undefined,
          wallpaper: wallpaper || undefined,
          contents: contents || undefined,
          scratches: scratches || undefined,
          engraving: engraving || undefined,
          exactSpot: exactSpot || undefined,
        };
        payload.verificationQuestions = questions;
      }

      const res = await fetch("/api/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json?.error?.message || "Could not submit report. Check required fields.");
        return;
      }
      toast(
        `${reportType === "FOUND" ? "Found" : "Lost"} item reported`,
        "Automated matching has been triggered.",
        "success",
      );
      router.push(`/items/${json.item.id}`);
    } catch {
      setErrorMsg("Network error submitting report.");
    } finally {
      setSubmitting(false);
    }
  }

  if (!user) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-muted-foreground">
          Please sign in to submit a {reportType.toLowerCase()} item report.
        </CardContent>
      </Card>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {errorMsg ? (
        <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200">
          {errorMsg}
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>
            {reportType === "FOUND" ? "Report Found Item" : "Report Lost Item"}
          </CardTitle>
          <CardDescription>
            Provide clear public attributes so our matching engine can connect lost and found reports.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="title">Item Title</Label>
            <Input
              id="title"
              required
              placeholder="e.g. Black Sony WH-1000XM5 Headphones"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="categoryId">Category</Label>
              <Select
                id="categoryId"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                {categories.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="locationId">Campus Location</Label>
              <Select
                id="locationId"
                value={locationId}
                onChange={(e) => setLocationId(e.target.value)}
              >
                {locations.map((l) => (
                  <option key={l._id} value={l._id}>
                    {l.name} ({l.zone})
                  </option>
                ))}
                <option value="__OTHER__">Other (Enter location manually)</option>
              </Select>
              {locationId === "__OTHER__" ? (
                <div className="mt-2 space-y-1">
                  <Label htmlFor="customLocation" className="text-xs text-muted-foreground">
                    Manual Campus Location / Address
                  </Label>
                  <Input
                    id="customLocation"
                    required
                    minLength={2}
                    maxLength={120}
                    placeholder="e.g. Block 55 Tea Stall, Main Sports Gate, Hostel 4..."
                    value={customLocation}
                    onChange={(e) => setCustomLocation(e.target.value)}
                  />
                </div>
              ) : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="occurredAt">
              Date &amp; Time {reportType === "FOUND" ? "Found" : "Lost"}
            </Label>
            <Input
              id="occurredAt"
              type="datetime-local"
              value={occurredAt}
              onChange={(e) => setOccurredAt(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="description">Description</Label>
            <Textarea
              id="description"
              required
              placeholder="Describe general appearance without revealing secret serial numbers..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="color">Color</Label>
              <Input id="color" value={color} onChange={(e) => setColor(e.target.value)} placeholder="Black" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="brand">Brand</Label>
              <Input id="brand" value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Sony" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="size">Size</Label>
              <Input id="size" value={size} onChange={(e) => setSize(e.target.value)} placeholder="Medium" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="marks">Visible Marks</Label>
              <Input id="marks" value={marks} onChange={(e) => setMarks(e.target.value)} placeholder="Blue sticker" />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="images">Photos (up to 5 — EXIF stripped &amp; blurred for public board)</Label>
            <div className="flex items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border bg-secondary px-4 py-2 text-sm font-medium hover:bg-accent">
                <Upload className="h-4 w-4" />
                <span>{uploading ? "Processing..." : "Upload / Capture Photos"}</span>
                <input
                  id="images"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  multiple
                  className="hidden"
                  onChange={handleFileSelect}
                  disabled={uploading || images.length >= 5}
                />
              </label>
              <span className="text-xs text-muted-foreground">{images.length} / 5 uploaded</span>
            </div>

            {images.length > 0 ? (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {images.map((img, i) => (
                  <div key={img.originalKey} className="relative overflow-hidden rounded-md border border-border">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/api/files/${img.thumbKey}`}
                      alt={`Uploaded preview ${i + 1}`}
                      className="h-24 w-full object-cover"
                    />
                    <button
                      type="button"
                      aria-label="Remove photo"
                      onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
                      className="absolute right-1 top-1 rounded bg-black/70 p-1 text-white"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {reportType === "FOUND" ? (
        <Card className="border-amber-300 dark:border-amber-800">
          <CardHeader>
            <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300">
              <ShieldAlert className="h-5 w-5" />
              <CardTitle>Private Identifying Details &amp; Ownership Challenge</CardTitle>
            </div>
            <CardDescription>
              Encrypted at rest with AES-256-GCM. Never displayed on the public board or in match suggestions.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="serialNumber">Serial Number / Last 4 Digits</Label>
                <Input
                  id="serialNumber"
                  value={serialNumber}
                  onChange={(e) => setSerialNumber(e.target.value)}
                  placeholder="SN-9921-X"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="exactSpot">Exact Spot Found</Label>
                <Input
                  id="exactSpot"
                  value={exactSpot}
                  onChange={(e) => setExactSpot(e.target.value)}
                  placeholder="Under 3rd floor desk #14"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="wallpaper">Wallpaper / Case Contents</Label>
                <Input
                  id="wallpaper"
                  value={wallpaper}
                  onChange={(e) => setWallpaper(e.target.value)}
                  placeholder="Mountain lock screen"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="scratches">Hidden Scratches / Engraving</Label>
                <Input
                  id="scratches"
                  value={scratches}
                  onChange={(e) => setScratches(e.target.value)}
                  placeholder="Initials M.K. inside clasp"
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="contents">Inside Contents</Label>
                <Input
                  id="contents"
                  value={contents}
                  onChange={(e) => setContents(e.target.value)}
                  placeholder="2 USB-C dongles + transit card"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="engraving">Engraving / Sticker Detail</Label>
                <Input
                  id="engraving"
                  value={engraving}
                  onChange={(e) => setEngraving(e.target.value)}
                  placeholder="Robotics club decal on base"
                />
              </div>
            </div>

            <div className="space-y-3 border-t border-border pt-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-semibold">Verification Questions (2–5 required)</h4>
                  <p className="text-xs text-muted-foreground">
                    Claimants must answer these correctly before handover can be scheduled.
                  </p>
                </div>
                {questions.length < 5 ? (
                  <Button type="button" variant="outline" size="sm" onClick={addQuestion}>
                    <Plus className="h-3.5 w-3.5" /> Add Question
                  </Button>
                ) : null}
              </div>

              {questions.map((q, idx) => (
                <div key={idx} className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-12">
                  <div className="sm:col-span-5">
                    <Label htmlFor={`q-prompt-${idx}`}>Question {idx + 1}</Label>
                    <Input
                      id={`q-prompt-${idx}`}
                      required
                      placeholder="What sticker or engraving is inside?"
                      value={q.prompt}
                      onChange={(e) =>
                        setQuestions((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, prompt: e.target.value } : item)),
                        )
                      }
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <Label htmlFor={`q-ans-${idx}`}>Expected Answer</Label>
                    <Input
                      id={`q-ans-${idx}`}
                      required
                      placeholder="Robotics club decal"
                      value={q.expectedAnswer}
                      onChange={(e) =>
                        setQuestions((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, expectedAnswer: e.target.value } : item,
                          ),
                        )
                      }
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Label htmlFor={`q-tol-${idx}`}>Matching</Label>
                    <Select
                      id={`q-tol-${idx}`}
                      value={q.tolerance}
                      onChange={(e) =>
                        setQuestions((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, tolerance: e.target.value as "FUZZY" | "EXACT" }
                              : item,
                          ),
                        )
                      }
                    >
                      <option value="FUZZY">Fuzzy</option>
                      <option value="EXACT">Exact</option>
                    </Select>
                  </div>
                  <div className="flex items-end sm:col-span-1">
                    {questions.length > 2 ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label="Remove question"
                        onClick={() => removeQuestion(idx)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : null}

      <div className="flex justify-end gap-3">
        <Button type="button" variant="outline" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? "Submitting..." : `Submit ${reportType === "FOUND" ? "Found" : "Lost"} Report`}
        </Button>
      </div>
    </form>
  );
}
