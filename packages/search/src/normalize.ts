import type { SearchMode } from "@common-thread/schema";
import type {
  DetectedSearchMode,
  HighlightSpan,
  SearchScopeFilter,
} from "./types.js";

export const QUESTION_WORDS = new Set([
  "did",
  "what",
  "why",
  "how",
  "when",
  "where",
  "who",
  "does",
  "is",
  "are",
  "can",
  "should",
  "was",
  "were",
  "has",
  "have",
  "which",
  "whose",
  "whom",
  "could",
  "would",
  "will",
]);

export const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "been",
  "being",
  "between",
  "by",
  "can",
  "could",
  "did",
  "do",
  "does",
  "for",
  "from",
  "had",
  "has",
  "have",
  "he",
  "her",
  "his",
  "how",
  "in",
  "into",
  "is",
  "it",
  "its",
  "of",
  "on",
  "or",
  "our",
  "she",
  "should",
  "some",
  "that",
  "the",
  "their",
  "them",
  "there",
  "these",
  "they",
  "this",
  "those",
  "to",
  "was",
  "we",
  "were",
  "what",
  "when",
  "where",
  "which",
  "while",
  "who",
  "whom",
  "whose",
  "why",
  "will",
  "with",
  "would",
  "you",
  "your",
  "about",
  "say",
  "said",
  "tell",
]);

export interface NormalizedQuery {
  raw: string;
  normalized: string;
  allWords: string[];
  contentTerms: string[];
  expandedTerms: string[];
  years: string[];
  hasQuestionMark: boolean;
  hasQuestionWord: boolean;
}

export function stemToken(token: string): string {
  let t = token.toLowerCase();
  if (t.length <= 3) return t;
  if (t.endsWith("ies") && t.length > 4) return `${t.slice(0, -3)}y`;
  if (t.endsWith("ing") && t.length > 5) return t.slice(0, -3);
  if (t.endsWith("ed") && t.length > 4) return t.slice(0, -2);
  if (t.endsWith("es") && t.length > 4 && !t.endsWith("ses")) return t.slice(0, -2);
  if (t.endsWith("s") && t.length > 3 && !t.endsWith("ss")) return t.slice(0, -1);
  return t;
}

export function tokenizeText(text: string): string[] {
  const cleaned = text
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .replace(/[^a-z0-9-]+/g, " ")
    .trim();

  if (!cleaned) return [];

  const result: string[] = [];
  for (const part of cleaned.split(/\s+/)) {
    if (!part) continue;
    result.push(part);
    if (part.includes("-")) {
      for (const sub of part.split("-")) {
        if (sub.length >= 2) {
          result.push(sub);
        }
      }
    }
  }
  return result;
}

export function normalizeQuery(raw: string): NormalizedQuery {
  const trimmed = raw.trim().replace(/\s+/g, " ");
  const hasQuestionMark = trimmed.includes("?");
  const rawWords = trimmed
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .replace(/[^a-z0-9-\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  const hasQuestionWord = rawWords.some((w) => QUESTION_WORDS.has(w));
  const years = rawWords.filter((w) => /^(19|20)\d{2}$/.test(w));

  const expanded: string[] = [];
  const seen = new Set<string>();
  const addTerm = (term: string) => {
    if (term.length >= 2 && !seen.has(term)) {
      seen.add(term);
      expanded.push(term);
    }
  };

  const contentTerms: string[] = [];
  for (const w of rawWords) {
    if (!STOP_WORDS.has(w) && w.length >= 2) {
      contentTerms.push(w);
      addTerm(w);
      if (w.includes("-")) {
        for (const sub of w.split("-")) {
          if (!STOP_WORDS.has(sub) && sub.length >= 2) {
            addTerm(sub);
          }
        }
      }
    }
  }

  // Fallback if all words were stopwords (e.g. "what is it?")
  if (contentTerms.length === 0) {
    for (const w of rawWords) {
      if (w.length >= 2) {
        contentTerms.push(w);
        addTerm(w);
      }
    }
  }

  return {
    raw,
    normalized: rawWords.join(" "),
    allWords: rawWords,
    contentTerms,
    expandedTerms: expanded,
    years,
    hasQuestionMark,
    hasQuestionWord,
  };
}

/**
 * Section 7 Mode Auto-detection:
 * - Topic scan: short phrase (<= 4 words, no question word, no '?')
 * - Question mode: full sentence (> 4 words) or has question word or '?'
 */
export function detectSearchMode(
  query: string,
  requestedMode?: SearchMode | "topic_scan"
): DetectedSearchMode {
  if (requestedMode === "question") return "question";
  if (requestedMode === "topic_scan" || requestedMode === "lexical") {
    return "topic_scan";
  }

  const parsed = normalizeQuery(query);
  if (parsed.hasQuestionMark || parsed.hasQuestionWord) {
    return "question";
  }
  if (parsed.allWords.length > 4) {
    return "question";
  }
  return "topic_scan";
}

export function parseScope(
  scope?: SearchScopeFilter | string
): SearchScopeFilter {
  if (!scope) return {};
  if (typeof scope !== "string") return scope;

  const trimmed = scope.trim();
  if (!trimmed || trimmed === "all" || trimmed === "public") {
    return trimmed === "public" ? { publicOnly: true } : {};
  }

  const filter: SearchScopeFilter = {};
  for (const part of trimmed.split(/[;,]/)) {
    const seg = part.trim();
    if (!seg) continue;
    const colonIdx = seg.indexOf(":");
    if (colonIdx === -1) {
      if (seg === "public") filter.publicOnly = true;
      continue;
    }
    const key = seg.slice(0, colonIdx).toLowerCase();
    const val = seg.slice(colonIdx + 1).trim();
    if (!val) continue;
    if (key === "space" || key === "spaceid") filter.spaceId = val;
    else if (key === "hub" || key === "hubid") filter.hubId = val;
    else if (key === "thread" || key === "threadid") filter.threadId = val;
  }
  return filter;
}

/**
 * Computes exact character offsets for query term matches inside verbatim text.
 * Never mutates or invents text.
 */
export function computeHighlightSpans(
  text: string,
  terms: string[]
): HighlightSpan[] {
  if (!text || terms.length === 0) return [];

  const lower = text.toLowerCase();
  const uniqueTerms = Array.from(
    new Set(
      terms
        .map((t) => t.toLowerCase().trim())
        .filter((t) => t.length >= 2)
    )
  ).sort((a, b) => b.length - a.length);

  const rawSpans: HighlightSpan[] = [];

  for (const term of uniqueTerms) {
    let idx = lower.indexOf(term);
    while (idx !== -1) {
      const before = idx > 0 ? (lower[idx - 1] ?? " ") : " ";
      const after = idx + term.length < lower.length ? (lower[idx + term.length] ?? " ") : " ";
      const boundaryBefore = !/[a-z0-9]/.test(before);
      const boundaryAfter = !/[a-z0-9]/.test(after) || term.length >= 4;
      if (boundaryBefore && boundaryAfter) {
        rawSpans.push({
          start: idx,
          end: idx + term.length,
          term: text.slice(idx, idx + term.length),
        });
      }
      idx = lower.indexOf(term, idx + Math.max(1, term.length));
    }
  }

  if (rawSpans.length === 0) return [];

  rawSpans.sort((a, b) => a.start - b.start || b.end - a.end);

  // Merge overlapping spans while keeping exact offsets
  const merged: HighlightSpan[] = [];
  for (const span of rawSpans) {
    const prev = merged[merged.length - 1];
    if (!prev || span.start > prev.end) {
      merged.push({ ...span });
    } else if (span.end > prev.end) {
      prev.end = span.end;
      prev.term = text.slice(prev.start, prev.end);
    }
  }

  return merged;
}
