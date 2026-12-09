import type { ActorContext, CommonThreadRepository } from "@common-thread/schema";
import { STOP_WORDS, stemToken, tokenizeText } from "./normalize.js";
import { cosineSimilarity, embedTextLocally } from "./semantic.js";
import type { DisagreementCandidate } from "./types.js";

export interface ComparableClaimItem {
  refType: "entry" | "passage";
  refId: string;
  entryId: string;
  threadId: string;
  title: string;
  text: string;
  sourceDate: string | null;
  speaker?: string | null;
}

const PERMISSIVE_PHRASES: Array<{ pattern: RegExp; weight: number; label: string }> = [
  { pattern: /\bshould not rush to ban\b/i, weight: 2.5, label: "warns against rushing to ban" },
  { pattern: /\bnot rush to ban\b/i, weight: 2.3, label: "warns against banning" },
  { pattern: /\bmarket discovery\b/i, weight: 2.2, label: "frames as market discovery" },
  { pattern: /\bbefore restricting\b/i, weight: 1.8, label: "cautions against restrictions" },
  { pattern: /\bhelp[s]? .* balance supply\b/i, weight: 1.8, label: "describes as helping balance supply" },
  { pattern: /\bdo not ban\b/i, weight: 2.0, label: "opposes ban" },
  { pattern: /\boppose[sd]? (a |the )?ban\b/i, weight: 2.2, label: "opposes ban" },
  { pattern: /\bsupport[s|ed|ing]?\b/i, weight: 1.3, label: "expresses support" },
  { pattern: /\ballow[s|ed|ing]?\b/i, weight: 1.2, label: "favors allowing" },
  { pattern: /\bpermit[s|ted|ting]?\b/i, weight: 1.1, label: "favors permitting" },
  { pattern: /\bencourage[sd]?\b/i, weight: 1.2, label: "encourages" },
  { pattern: /\bbeneficial\b/i, weight: 1.3, label: "frames as beneficial" },
  { pattern: /\bapprove[sd]?\b/i, weight: 1.2, label: "approves" },
  { pattern: /\bfavor[s|ed|ing]?\b/i, weight: 1.2, label: "favors" },
  { pattern: /\bprotect[s|ed|ing]? (innovation|providers|tools)\b/i, weight: 1.5, label: "protects tools" },
];

const RESTRICTIVE_PHRASES: Array<{ pattern: RegExp; weight: number; label: string }> = [
  { pattern: /\bprice-fixing\b/i, weight: 2.5, label: "characterizes as price-fixing" },
  { pattern: /\bwill not stand by\b/i, weight: 2.2, label: "pledges intervention" },
  { pattern: /\bautomated cartels?\b/i, weight: 2.4, label: "calls automated cartels" },
  { pattern: /\bcartels?\b/i, weight: 1.8, label: "alleges cartel behavior" },
  { pattern: /\bsqueeze[sd]?\b/i, weight: 1.4, label: "describes squeezing renters" },
  { pattern: /\bprohibit(ion|s|ed|ing)?\b/i, weight: 1.8, label: "calls for prohibition" },
  { pattern: /\boppos(e|es|ed|ing)\b/i, weight: 1.5, label: "expresses opposition" },
  { pattern: /\bstatewide ban\b|\bban (on|all|the|such|these)\b|\bmust ban\b|\bshould ban\b/i, weight: 2.0, label: "calls for ban" },
  { pattern: /\bstop[s]? competing\b/i, weight: 1.6, label: "alleges anti-competitive harm" },
  { pattern: /\bconcerted action\b|\billegal\b|\bunlawful\b/i, weight: 1.8, label: "alleges illegality" },
  { pattern: /\bcondemn[s|ed|ing]?\b/i, weight: 1.7, label: "condemns" },
  { pattern: /\breject[s|ed|ing]?\b/i, weight: 1.5, label: "rejects" },
  { pattern: /\beliminate[sd]?\b/i, weight: 1.5, label: "calls to eliminate" },
  { pattern: /\bpredatory\b|\bharmful\b|\babusive\b/i, weight: 1.6, label: "characterizes as harmful" },
  { pattern: /\bagainst\b/i, weight: 0.9, label: "positions against" },
];

interface StanceAnalysis {
  polarity: number; // negative = restrictive/opposing, positive = permissive/supporting
  permissiveScore: number;
  restrictiveScore: number;
  signals: string[];
}

export function analyzeClaimStance(text: string): StanceAnalysis {
  let working = text;
  let permissiveScore = 0;
  let restrictiveScore = 0;
  const signals: string[] = [];

  // Match permissive/reversing phrases first so "should not rush to ban" isn't double-counted as "ban"
  for (const rule of PERMISSIVE_PHRASES) {
    if (rule.pattern.test(working)) {
      permissiveScore += rule.weight;
      signals.push(rule.label);
      working = working.replace(rule.pattern, " ");
    }
  }

  for (const rule of RESTRICTIVE_PHRASES) {
    if (rule.pattern.test(working)) {
      restrictiveScore += rule.weight;
      signals.push(rule.label);
      working = working.replace(rule.pattern, " ");
    }
  }

  const total = permissiveScore + restrictiveScore;
  const polarity =
    total > 0 ? (permissiveScore - restrictiveScore) / Math.max(1.5, total) : 0;

  return {
    polarity,
    permissiveScore,
    restrictiveScore,
    signals,
  };
}

const GENERIC_STANCE_WORDS = new Set([
  "ban",
  "allow",
  "support",
  "oppose",
  "against",
  "help",
  "stop",
  "should",
  "will",
  "not",
  "rush",
  "stand",
  "name",
  "another",
  "simply",
]);

function extractTopicTerms(text: string, title: string): Set<string> {
  const combined = `${title} ${text}`;
  const result = new Set<string>();
  for (const tok of tokenizeText(combined)) {
    if (tok.length < 3) continue;
    if (STOP_WORDS.has(tok) || GENERIC_STANCE_WORDS.has(tok)) continue;
    result.add(stemToken(tok));
  }
  return result;
}

export interface DetectDisagreementsOptions {
  threshold?: number;
  maxResults?: number;
}

/**
 * Compares pairs of top passages/entries from the same thread to detect
 * opposing stances on the same claim (e.g. Sen. Calloway's 2021 vs 2024 quotes).
 * Emits "These two may disagree" only above the confidence threshold.
 */
export function detectDisagreements(
  items: ComparableClaimItem[],
  options: DetectDisagreementsOptions = {}
): DisagreementCandidate[] {
  const threshold = options.threshold ?? 0.62;
  const maxResults = options.maxResults ?? 6;

  // Group by threadId so we only compare items within the same thread
  const byThread = new Map<string, ComparableClaimItem[]>();
  for (const item of items) {
    const list = byThread.get(item.threadId) ?? [];
    list.push(item);
    byThread.set(item.threadId, list);
  }

  const candidates: DisagreementCandidate[] = [];
  const seenPairs = new Set<string>();

  for (const [threadId, threadItems] of byThread.entries()) {
    if (threadItems.length < 2) continue;

    // Precompute stance, topic terms, and local embedding
    const analyzed = threadItems.map((item) => ({
      item,
      stance: analyzeClaimStance(item.text),
      topics: extractTopicTerms(item.text, item.title),
      vec: embedTextLocally(`${item.title} ${item.text}`),
    }));

    for (let i = 0; i < analyzed.length; i++) {
      for (let j = i + 1; j < analyzed.length; j++) {
        const a = analyzed[i]!;
        const b = analyzed[j]!;

        // Skip comparing two passages from the exact same entry
        if (a.item.entryId === b.item.entryId) continue;

        const pairKey = [a.item.entryId, b.item.entryId].sort().join("::");
        if (seenPairs.has(pairKey)) continue;

        // Require genuinely opposite stances (one negative, one positive)
        const oppositePolarity =
          (a.stance.polarity <= -0.35 && b.stance.polarity >= 0.35) ||
          (a.stance.polarity >= 0.35 && b.stance.polarity <= -0.35);

        if (!oppositePolarity) continue;

        // Compute shared topic terms and semantic similarity
        const sharedTerms: string[] = [];
        for (const t of a.topics) {
          if (b.topics.has(t)) sharedTerms.push(t);
        }

        const semSim = cosineSimilarity(a.vec, b.vec);
        const topicScore = Math.min(1, sharedTerms.length / 4);

        // Require meaningful shared claim context
        if (sharedTerms.length < 2 && semSim < 0.32) continue;

        const polarityGap = Math.min(
          1,
          Math.abs(a.stance.polarity - b.stance.polarity) / 1.8
        );
        const strengthBonus =
          Math.min(
            1,
            (Math.max(a.stance.restrictiveScore, a.stance.permissiveScore) +
              Math.max(b.stance.restrictiveScore, b.stance.permissiveScore)) /
              8
          ) * 0.15;

        const sameSpeakerBonus =
          a.item.speaker &&
          b.item.speaker &&
          a.item.speaker.toLowerCase() === b.item.speaker.toLowerCase()
            ? 0.08
            : 0;

        const dateShiftBonus =
          a.item.sourceDate &&
          b.item.sourceDate &&
          a.item.sourceDate !== b.item.sourceDate
            ? 0.06
            : 0;

        const confidence = Math.min(
          0.99,
          Math.round(
            (polarityGap * 0.48 +
              Math.max(topicScore, semSim) * 0.32 +
              strengthBonus +
              sameSpeakerBonus +
              dateShiftBonus) *
              1000
          ) / 1000
        );

        if (confidence < threshold) continue;

        seenPairs.add(pairKey);

        // Order older -> newer
        const [older, newer] = orderOlderFirst(a, b);
        const olderSignal = older.stance.signals[0] ?? "opposing framing";
        const newerSignal = newer.stance.signals[0] ?? "contrasting framing";

        candidates.push({
          id: `disagree:${older.item.refId}:${newer.item.refId}`,
          threadId,
          fromRefType: older.item.refType,
          fromRefId: older.item.refId,
          toRefType: newer.item.refType,
          toRefId: newer.item.refId,
          olderDate: older.item.sourceDate,
          newerDate: newer.item.sourceDate,
          olderTitle: older.item.title,
          newerTitle: newer.item.title,
          olderSnippet: older.item.text.slice(0, 260),
          newerSnippet: newer.item.text.slice(0, 260),
          confidence,
          label: "These two may disagree",
          reason: `Earlier passage ${olderSignal}; later passage ${newerSignal}.`,
          sharedTopicTerms: sharedTerms.slice(0, 8),
        });
      }
    }
  }

  candidates.sort((a, b) => b.confidence - a.confidence);
  return candidates.slice(0, maxResults);
}

function orderOlderFirst<T extends { item: ComparableClaimItem }>(
  a: T,
  b: T
): [T, T] {
  const da = a.item.sourceDate ?? "9999-99-99";
  const db = b.item.sourceDate ?? "9999-99-99";
  return da <= db ? [a, b] : [b, a];
}

/**
 * Reusable link-suggestion helper for `GET /v1/links/suggestions?thread=:id`.
 * Respects actor visibility via `repo.getThreadDetail`.
 */
export function suggestDisagreementLinksForThread(
  repo: CommonThreadRepository,
  threadId: string,
  actor: ActorContext,
  options: DetectDisagreementsOptions = {}
): DisagreementCandidate[] {
  const detail = repo.getThreadDetail(threadId, actor);
  if (!detail) return [];

  const items: ComparableClaimItem[] = [];
  for (const row of detail.entries) {
    if (row.entry.withdrawn_at !== null) continue;
    if (row.passages.length > 0) {
      for (const p of row.passages) {
        items.push({
          refType: "passage",
          refId: p.id,
          entryId: row.entry.id,
          threadId: detail.thread.id,
          title: row.entry.title,
          text: p.text,
          sourceDate: row.entry.source_date,
          speaker: p.speaker,
        });
      }
    } else if (row.current_version?.body) {
      items.push({
        refType: "entry",
        refId: row.entry.id,
        entryId: row.entry.id,
        threadId: detail.thread.id,
        title: row.entry.title,
        text: row.current_version.body,
        sourceDate: row.entry.source_date,
        speaker: null,
      });
    }
  }

  return detectDisagreements(items, options);
}
