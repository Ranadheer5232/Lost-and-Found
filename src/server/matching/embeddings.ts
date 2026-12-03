import crypto from "crypto";
import { getEnv } from "@/lib/env";
import { ItemModel } from "@/server/models";
import type { ItemType } from "@/lib/constants";

const LOCAL_DIM = 128;

// Semantic synonym groups to bridge common campus lost-and-found phrasing locally
const SYNONYM_CANONICAL: Record<string, string> = {
  laptop: "computer",
  macbook: "computer",
  notebook: "computer",
  ultrabook: "computer",
  earbuds: "audio",
  airpods: "audio",
  headphones: "audio",
  headset: "audio",
  rucksack: "bag",
  backpack: "bag",
  satchel: "bag",
  tote: "bag",
  purse: "wallet",
  billfold: "wallet",
  cardholder: "wallet",
  phone: "mobile",
  smartphone: "mobile",
  iphone: "mobile",
  android: "mobile",
  tumbler: "bottle",
  flask: "bottle",
  thermos: "bottle",
  spectacles: "glasses",
  eyeglasses: "glasses",
  sunglasses: "glasses",
};

function expandTokens(text: string): string[] {
  const raw = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  const expanded: string[] = [];
  for (const tok of raw) {
    expanded.push(tok);
    const canon = SYNONYM_CANONICAL[tok];
    if (canon) expanded.push(canon, canon);
    // Character 3-grams for morphological tolerance
    if (tok.length >= 4) {
      for (let i = 0; i <= tok.length - 3; i++) {
        expanded.push(tok.slice(i, i + 3));
      }
    }
  }
  return expanded;
}

/**
 * Deterministic 128-dim unit-normalized feature-hashing embedding vector
 * used as local fallback when no external embedding API key is configured.
 */
export function computeLocalSemanticVector(text: string): number[] {
  const vec = new Array<number>(LOCAL_DIM).fill(0);
  const tokens = expandTokens(text);
  for (const tok of tokens) {
    const hash = crypto.createHash("sha256").update(tok).digest();
    const bucket = hash.readUInt16BE(0) % LOCAL_DIM;
    const sign = (hash[2]! & 1) === 0 ? 1 : -1;
    vec[bucket] = (vec[bucket] ?? 0) + sign;
  }
  const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0));
  if (norm === 0) return vec;
  return vec.map((v) => Math.round((v / norm) * 10000) / 10000);
}

export async function generateEmbedding(text: string): Promise<number[]> {
  const apiKey = getEnv().OPENAI_API_KEY;
  if (apiKey && process.env.NODE_ENV !== "test") {
    try {
      const res = await fetch("https://api.openai.com/v1/embeddings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ model: "text-embedding-3-small", input: text.slice(0, 2000) }),
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const json = (await res.json()) as { data?: Array<{ embedding: number[] }> };
        if (json.data?.[0]?.embedding?.length) {
          return json.data[0].embedding;
        }
      }
    } catch {
      // fall through to deterministic local semantic vector
    }
  }
  return computeLocalSemanticVector(text);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  if (normA === 0 || normB === 0) return 0;
  return Math.max(0, Math.min(1, dot / (Math.sqrt(normA) * Math.sqrt(normB))));
}

/**
 * Queries MongoDB Atlas Vector Search when enabled; falls back cleanly on local Mongo.
 */
export async function queryAtlasVectorCandidates(
  embedding: number[],
  targetType: ItemType,
  limit = 20,
) {
  if (process.env.ATLAS_VECTOR_INDEX !== "true") {
    return [];
  }
  try {
    return await ItemModel.aggregate([
      {
        $vectorSearch: {
          index: "item_embedding_index",
          path: "embedding",
          queryVector: embedding,
          numCandidates: 100,
          limit,
          filter: { type: targetType },
        },
      },
    ]);
  } catch {
    return [];
  }
}
