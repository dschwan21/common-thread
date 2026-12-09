import { STOP_WORDS, stemToken, tokenizeText } from "./normalize.js";
import type { SearchEmbeddingAdapter } from "./types.js";

const VECTOR_DIM = 256;

/**
 * Curated concept clusters so local deterministic embeddings capture
 * paraphrases and policy/civic accountability synonyms without external API keys.
 */
const CONCEPT_CLUSTERS: Record<string, string[]> = {
  concept_pricing_algo: [
    "rent-pricing",
    "pricing",
    "algorithm",
    "algorithmic",
    "software",
    "analytics",
    "yield",
    "automated",
    "revenue-management",
    "rent-setting",
    "engine",
    "benchmark",
    "benchmarks",
  ],
  concept_antitrust: [
    "price-fixing",
    "cartel",
    "cartels",
    "antitrust",
    "collusion",
    "sherman",
    "concerted",
    "monopoly",
    "non-public",
    "pooling",
  ],
  concept_rent_control: [
    "rent",
    "rents",
    "renter",
    "renters",
    "stabilization",
    "cap",
    "caps",
    "freeze",
    "cpi",
    "renewal",
    "renewals",
    "lease",
    "affordability",
  ],
  concept_lobbying: [
    "lobby",
    "lobbying",
    "advocacy",
    "disclosure",
    "disclosures",
    "council",
    "association",
    "briefings",
    "spend",
    "donations",
    "ethics",
    "trade",
  ],
  concept_zoning: [
    "zoning",
    "upzoning",
    "fourplex",
    "fourplexes",
    "density",
    "transit",
    "corridor",
    "corridors",
    "parking",
    "height",
    "parcel",
    "adu",
    "multifamily",
    "ordinance",
  ],
  concept_eviction: [
    "eviction",
    "evictions",
    "tenant",
    "tenants",
    "cure",
    "notice",
    "court",
    "judgments",
    "judge",
    "landlord",
    "landlords",
  ],
  concept_position_shift: [
    "change",
    "changed",
    "reverse",
    "reversed",
    "reversal",
    "shift",
    "shifted",
    "stance",
    "position",
    "flip",
    "contradict",
    "disagree",
    "oppose",
    "support",
  ],
  concept_regulation_ban: [
    "ban",
    "prohibit",
    "prohibition",
    "restrict",
    "restricting",
    "regulate",
    "regulators",
    "legislation",
    "bill",
    "statute",
    "committee",
    "vote",
  ],
};

const TERM_TO_CONCEPTS = new Map<string, string[]>();
for (const [concept, words] of Object.entries(CONCEPT_CLUSTERS)) {
  for (const w of words) {
    const key = stemToken(w);
    const list = TERM_TO_CONCEPTS.get(key) ?? [];
    if (!list.includes(concept)) list.push(concept);
    TERM_TO_CONCEPTS.set(key, list);

    const rawList = TERM_TO_CONCEPTS.get(w) ?? [];
    if (!rawList.includes(concept)) rawList.push(concept);
    TERM_TO_CONCEPTS.set(w, rawList);
  }
}

function fnv1aHash(str: string): number {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function addHashedFeature(vec: number[], feature: string, weight: number): void {
  const h1 = fnv1aHash(feature);
  const h2 = fnv1aHash(`${feature}#2`);
  const idx1 = h1 % vec.length;
  const idx2 = h2 % vec.length;
  const sign1 = (h1 & 1) === 0 ? 1 : -1;
  const sign2 = (h2 & 1) === 0 ? 1 : -1;
  vec[idx1] = (vec[idx1] ?? 0) + sign1 * weight;
  vec[idx2] = (vec[idx2] ?? 0) + sign2 * weight * 0.5;
}

export function extractConceptClusters(text: string): Set<string> {
  const result = new Set<string>();
  const tokens = tokenizeText(text);
  for (const rawTok of tokens) {
    if (rawTok.length < 2 || STOP_WORDS.has(rawTok)) continue;
    const stemmed = stemToken(rawTok);
    const concepts =
      TERM_TO_CONCEPTS.get(rawTok) ?? TERM_TO_CONCEPTS.get(stemmed) ?? [];
    for (const c of concepts) {
      result.add(c);
    }
  }
  return result;
}

export function embedTextLocally(text: string): number[] {
  const vec = new Array<number>(VECTOR_DIM).fill(0);
  const tokens = tokenizeText(text);

  for (const rawTok of tokens) {
    if (rawTok.length < 2 || STOP_WORDS.has(rawTok)) continue;
    const stemmed = stemToken(rawTok);

    // Exact & stemmed token features
    addHashedFeature(vec, `tok:${rawTok}`, 1.4);
    addHashedFeature(vec, `stem:${stemmed}`, 1.1);

    // Character 3-grams for morphological/fuzzy recall
    if (rawTok.length >= 4) {
      for (let i = 0; i <= rawTok.length - 3; i++) {
        addHashedFeature(vec, `ng:${rawTok.slice(i, i + 3)}`, 0.25);
      }
    }

    // Concept/synonym cluster expansion
    const concepts =
      TERM_TO_CONCEPTS.get(rawTok) ?? TERM_TO_CONCEPTS.get(stemmed) ?? [];
    for (const concept of concepts) {
      addHashedFeature(vec, `con:${concept}`, 1.8);
    }
  }

  // L2 normalize
  let normSq = 0;
  for (let i = 0; i < vec.length; i++) {
    normSq += (vec[i] ?? 0) * (vec[i] ?? 0);
  }
  const norm = Math.sqrt(normSq);
  if (norm > 0) {
    for (let i = 0; i < vec.length; i++) {
      vec[i] = (vec[i] ?? 0) / norm;
    }
  }

  return vec;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export class LocalSemanticEmbedder implements SearchEmbeddingAdapter {
  embedSync(text: string): number[] {
    return embedTextLocally(text);
  }

  async embed(texts: string[]): Promise<number[][]> {
    return texts.map((t) => embedTextLocally(t));
  }
}

export const defaultLocalEmbedder = new LocalSemanticEmbedder();
