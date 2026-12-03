import type { ICampusLocation, IItem, IMatchBreakdown } from "@/server/models";
import { hammingDistanceHex } from "@/server/services/imageService";

export interface MatchCandidateContext {
  lostItem: IItem;
  foundItem: IItem;
  lostLocation: ICampusLocation | null;
  foundLocation: ICampusLocation | null;
}

export interface MatchScoreResult {
  score: number;
  strategy: "lexical" | "hybrid";
  breakdown: IMatchBreakdown;
  explanations: string[];
}

export interface MatchingStrategy {
  readonly name: "lexical" | "hybrid";
  score(ctx: MatchCandidateContext): Promise<MatchScoreResult>;
}

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "near",
  "from",
  "that",
  "this",
  "lost",
  "found",
  "item",
  "campus",
]);

export function tokenizeNormalized(text: string): Set<string> {
  const tokens = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
  return new Set(tokens);
}

export function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function computeAttributeScore(lost: IItem, found: IItem): {
  pts: number;
  notes: string[];
} {
  let pts = 0;
  const notes: string[] = [];
  const lAttr = lost.attributes ?? {};
  const fAttr = found.attributes ?? {};

  if (
    lAttr.color &&
    fAttr.color &&
    lAttr.color.trim().toLowerCase() === fAttr.color.trim().toLowerCase()
  ) {
    pts += 7;
    notes.push(`Color match (${fAttr.color})`);
  }
  if (
    lAttr.brand &&
    fAttr.brand &&
    lAttr.brand.trim().toLowerCase() === fAttr.brand.trim().toLowerCase()
  ) {
    pts += 6;
    notes.push(`Brand match (${fAttr.brand})`);
  }
  if (
    lAttr.size &&
    fAttr.size &&
    lAttr.size.trim().toLowerCase() === fAttr.size.trim().toLowerCase()
  ) {
    pts += 2;
    notes.push(`Size match (${fAttr.size})`);
  }
  return { pts: Math.min(15, pts), notes };
}

export function computeLocationScore(
  lostLoc: ICampusLocation | null,
  foundLoc: ICampusLocation | null,
  lostItem?: Pick<IItem, "customLocation" | "generalArea">,
  foundItem?: Pick<IItem, "customLocation" | "generalArea">,
): { pts: number; note?: string } {
  if (lostLoc && foundLoc) {
    if (String(lostLoc._id) === String(foundLoc._id)) {
      return { pts: 20, note: `Exact area match (${foundLoc.publicAreaLabel})` };
    }
    if (lostLoc.building.toLowerCase() === foundLoc.building.toLowerCase()) {
      return { pts: 14, note: `Same building (${foundLoc.building})` };
    }
    if (lostLoc.zone.toLowerCase() === foundLoc.zone.toLowerCase()) {
      return { pts: 10, note: `Same campus zone (${foundLoc.zone})` };
    }
    return { pts: 0 };
  }

  const lostLabel = (lostLoc?.name ?? lostItem?.customLocation ?? lostItem?.generalArea ?? "").trim();
  const foundLabel = (foundLoc?.name ?? foundItem?.customLocation ?? foundItem?.generalArea ?? "").trim();
  if (!lostLabel || !foundLabel) return { pts: 0 };

  if (lostLabel.toLowerCase() === foundLabel.toLowerCase()) {
    return { pts: 16, note: `Matching area (${foundItem?.generalArea ?? foundLabel})` };
  }
  const overlap = jaccardSimilarity(tokenizeNormalized(lostLabel), tokenizeNormalized(foundLabel));
  if (overlap >= 0.4) {
    return { pts: 10, note: `Similar area (${foundItem?.generalArea ?? foundLabel})` };
  }
  return { pts: 0 };
}

export function computeTimeScore(lostAt: Date, foundAt: Date): { pts: number; note?: string } {
  const diffHours = (new Date(foundAt).getTime() - new Date(lostAt).getTime()) / (1000 * 60 * 60);
  // Allow up to 12 hours clock/reporting tolerance prior to lost timestamp
  if (diffHours < -12) {
    return { pts: 0 };
  }
  const effectiveHours = Math.max(0, diffHours);
  const days = effectiveHours / 24;
  // Exponential decay over ~21 days
  const pts = Math.round(15 * Math.exp(-days / 10));
  if (pts >= 10) {
    return { pts, note: "Found shortly after reported loss time" };
  }
  if (pts >= 4) {
    return { pts, note: "Found within reasonable time window" };
  }
  return { pts };
}

export function computeImagePHashScore(lost: IItem, found: IItem): { pts: number; note?: string } {
  const lostImgs = lost.images ?? [];
  const foundImgs = found.images ?? [];
  if (lostImgs.length === 0 || foundImgs.length === 0) return { pts: 0 };

  let bestDist = 64;
  for (const li of lostImgs) {
    for (const fi of foundImgs) {
      const d = hammingDistanceHex(li.pHash, fi.pHash);
      if (d < bestDist) bestDist = d;
    }
  }
  if (bestDist <= 6) return { pts: 10, note: "Strong visual image similarity (pHash)" };
  if (bestDist <= 12) return { pts: 6, note: "Moderate visual image similarity (pHash)" };
  return { pts: 0 };
}

export class LexicalMatchingStrategy implements MatchingStrategy {
  readonly name = "lexical" as const;

  async score(ctx: MatchCandidateContext): Promise<MatchScoreResult> {
    const explanations: string[] = [];

    const lostTokens = tokenizeNormalized(`${ctx.lostItem.title} ${ctx.lostItem.description}`);
    const foundTokens = tokenizeNormalized(
      `${ctx.foundItem.title} ${ctx.foundItem.redactedDescription}`,
    );
    const jaccard = jaccardSimilarity(lostTokens, foundTokens);
    const textPts = Math.round(jaccard * 30);
    if (textPts >= 10) {
      explanations.push(`Text overlap (${Math.round(jaccard * 100)}%)`);
    }

    const sameCategory = String(ctx.lostItem.categoryId) === String(ctx.foundItem.categoryId);
    const categoryPts = sameCategory ? 20 : 0;
    if (sameCategory) {
      explanations.push("Same item category");
    }

    const attr = computeAttributeScore(ctx.lostItem, ctx.foundItem);
    explanations.push(...attr.notes);

    const loc = computeLocationScore(ctx.lostLocation, ctx.foundLocation, ctx.lostItem, ctx.foundItem);
    if (loc.note) explanations.push(loc.note);

    const time = computeTimeScore(ctx.lostItem.occurredAt, ctx.foundItem.occurredAt);
    if (time.note) explanations.push(time.note);

    const pHash = computeImagePHashScore(ctx.lostItem, ctx.foundItem);
    if (pHash.note) explanations.push(pHash.note);

    const total = Math.min(
      100,
      textPts + categoryPts + attr.pts + loc.pts + time.pts + pHash.pts,
    );

    return {
      score: total,
      strategy: this.name,
      breakdown: {
        text: textPts,
        semantic: 0,
        category: categoryPts,
        attributes: attr.pts,
        location: loc.pts,
        time: time.pts,
        imagePHash: pHash.pts,
      },
      explanations,
    };
  }
}
