import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function formatDate(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function formatDateTime(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Produces deterministic JSON serialization with sorted keys for cryptographic hashing.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }
  if (value instanceof Date) {
    return JSON.stringify(value.toISOString());
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((k) => record[k] !== undefined)
    .sort();
  const entries = keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(record[k])}`);
  return `{${entries.join(",")}}`;
}

/**
 * Converts a YYYY-MM-DD local calendar date into a UTC ISO boundary string
 * spanning the start (00:00:00.000) or end (23:59:59.999) of that local day.
 */
export function toLocalDayBoundaryIso(dateInput: string, endOfDay: boolean): string | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateInput.trim());
  if (!match) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1970 || year > 2100) return undefined;
  const d = endOfDay
    ? new Date(year, month - 1, day, 23, 59, 59, 999)
    : new Date(year, month - 1, day, 0, 0, 0, 0);
  if (Number.isNaN(d.getTime())) return undefined;
  return d.toISOString();
}

/**
 * Parses `from` / `to` date query parameters safely, expanding date-only
 * `to` values (`YYYY-MM-DD`) to end-of-day (23:59:59.999Z) so the end date is inclusive.
 */
export function buildDateRangeFilter(
  from?: string,
  to?: string,
): { $gte?: Date; $lte?: Date } | null {
  const parseBound = (raw: string, endOfDay: boolean): Date | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const year = Number(trimmed.slice(0, 4));
      if (year < 1970 || year > 2100) return null;
      const d = new Date(`${trimmed}${endOfDay ? "T23:59:59.999Z" : "T00:00:00.000Z"}`);
      return Number.isNaN(d.getTime()) ? null : d;
    }
    const d = new Date(trimmed);
    if (Number.isNaN(d.getTime()) || d.getUTCFullYear() < 1970) return null;
    return d;
  };

  const range: { $gte?: Date; $lte?: Date } = {};
  const gte = from ? parseBound(from, false) : null;
  const lte = to ? parseBound(to, true) : null;
  if (gte) range.$gte = gte;
  if (lte) range.$lte = lte;
  return range.$gte || range.$lte ? range : null;
}
