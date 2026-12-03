import {
  computeAttributeScore,
  computeImagePHashScore,
  computeLocationScore,
  computeTimeScore,
  jaccardSimilarity,
  tokenizeNormalized,
  type MatchCandidateContext,
  type MatchScoreResult,
  type MatchingStrategy,
} from "./strategy";
import { computeLocalSemanticVector, cosineSimilarity } from "./embeddings";

export class HybridMatchingStrategy implements MatchingStrategy {
  readonly name = "hybrid" as const;

  async score(ctx: MatchCandidateContext): Promise<MatchScoreResult> {
    const explanations: string[] = [];

    const lostText = `${ctx.lostItem.title} ${ctx.lostItem.description}`;
    const foundText = `${ctx.foundItem.title} ${ctx.foundItem.redactedDescription}`;

    const lostTokens = tokenizeNormalized(lostText);
    const foundTokens = tokenizeNormalized(foundText);
    const jaccard = jaccardSimilarity(lostTokens, foundTokens);
    const textPts = Math.round(jaccard * 20);
    if (textPts >= 6) {
      explanations.push(`Lexical overlap (${Math.round(jaccard * 100)}%)`);
    }

    const lostVec =
      ctx.lostItem.embedding && ctx.lostItem.embedding.length > 0
        ? ctx.lostItem.embedding
        : computeLocalSemanticVector(lostText);
    const foundVec =
      ctx.foundItem.embedding && ctx.foundItem.embedding.length > 0
        ? ctx.foundItem.embedding
        : computeLocalSemanticVector(foundText);

    const semSim = cosineSimilarity(lostVec, foundVec);
    const semanticPts = Math.round(semSim * 15);
    if (semanticPts >= 6) {
      explanations.push(`Semantic similarity (${Math.round(semSim * 100)}%)`);
    }

    const sameCategory = String(ctx.lostItem.categoryId) === String(ctx.foundItem.categoryId);
    const categoryPts = sameCategory ? 18 : 0;
    if (sameCategory) explanations.push("Same category");

    const attr = computeAttributeScore(ctx.lostItem, ctx.foundItem);
    const attrPts = Math.min(14, attr.pts);
    explanations.push(...attr.notes);

    const loc = computeLocationScore(ctx.lostLocation, ctx.foundLocation, ctx.lostItem, ctx.foundItem);
    const locPts = Math.min(18, loc.pts);
    if (loc.note) explanations.push(loc.note);

    const time = computeTimeScore(ctx.lostItem.occurredAt, ctx.foundItem.occurredAt);
    const timePts = Math.min(10, Math.round((time.pts / 15) * 10));
    if (time.note) explanations.push(time.note);

    const pHash = computeImagePHashScore(ctx.lostItem, ctx.foundItem);
    if (pHash.note) explanations.push(pHash.note);

    const total = Math.min(
      100,
      textPts + semanticPts + categoryPts + attrPts + locPts + timePts + pHash.pts,
    );

    return {
      score: total,
      strategy: this.name,
      breakdown: {
        text: textPts,
        semantic: semanticPts,
        category: categoryPts,
        attributes: attrPts,
        location: locPts,
        time: timePts,
        imagePHash: pHash.pts,
      },
      explanations,
    };
  }
}
