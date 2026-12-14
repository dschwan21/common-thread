import { allHolesOf } from "./ops";
import type { Hole, Hub, Step, Store } from "./types";

/**
 * Plain keyword search over one hub. It only ever returns text the author
 * entered, with the matching words marked. No synonyms, no generated answers.
 */

const STOP = new Set(
  "a an and are as at be but by for from had has have he her his i if in into is it its me my of on or our she so that the their them then there these they this to was we were what when where which who will with you your".split(
    " ",
  ),
);

export function terms(query: string): string[] {
  const out: string[] = [];
  for (const raw of query.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/)) {
    if (!raw || STOP.has(raw) || out.includes(raw)) continue;
    out.push(raw);
  }
  return out;
}

export interface Segment {
  text: string;
  hit: boolean;
}

export interface SearchHit {
  hole: Hole;
  step: Step | null; // null = the hole's own title or question matched
  stepIndex: number;
  field: "quote" | "note" | "title" | "question" | "attribution" | "context";
  segments: Segment[];
  score: number;
}

function wordRegex(ts: string[]): RegExp {
  const escaped = ts.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  // Match a term at the start of a word; allow simple suffixes (warn -> warned, warning).
  return new RegExp(`\\b(${escaped.join("|")})[a-z0-9]*`, "gi");
}

function countHits(text: string, re: RegExp, ts: string[]): { distinct: number; total: number } {
  const seen = new Set<string>();
  let total = 0;
  const folded = text.normalize("NFKD").replace(/[̀-ͯ]/g, "");
  for (const m of folded.matchAll(re)) {
    total++;
    const w = m[0].toLowerCase();
    const t = ts.find((x) => w.startsWith(x));
    if (t) seen.add(t);
  }
  return { distinct: seen.size, total };
}

/** Cut `text` to a window around the first hit and split it into marked segments. */
export function highlight(text: string, re: RegExp, radius = 140): Segment[] {
  const folded = text.normalize("NFKD").replace(/[̀-ͯ]/g, "");
  // Folding can change length when accents exist; fall back to the original if so.
  const base = folded.length === text.length ? folded : text;
  re.lastIndex = 0;
  const first = re.exec(base);
  let start = 0;
  let end = text.length;
  if (first && text.length > radius * 2) {
    start = Math.max(0, first.index - radius);
    end = Math.min(text.length, first.index + radius);
    // Snap to word boundaries.
    if (start > 0) start = text.indexOf(" ", start) + 1 || start;
    if (end < text.length) {
      const sp = text.lastIndexOf(" ", end);
      if (sp > start) end = sp;
    }
  }
  const segs: Segment[] = [];
  if (start > 0) segs.push({ text: "… ", hit: false });
  let cursor = start;
  re.lastIndex = 0;
  for (const m of base.slice(0, end).matchAll(re)) {
    const i = m.index ?? 0;
    if (i < start) continue;
    if (i > cursor) segs.push({ text: text.slice(cursor, i), hit: false });
    segs.push({ text: text.slice(i, i + m[0].length), hit: true });
    cursor = i + m[0].length;
  }
  if (cursor < end) segs.push({ text: text.slice(cursor, end), hit: false });
  if (end < text.length) segs.push({ text: " …", hit: false });
  return segs;
}

export function searchHub(store: Store, hub: Hub, query: string, limit = 30): SearchHit[] {
  const ts = terms(query);
  if (!ts.length) return [];
  const re = wordRegex(ts);
  const hits: SearchHit[] = [];

  const consider = (
    hole: Hole,
    step: Step | null,
    stepIndex: number,
    fields: Array<[SearchHit["field"], string, number]>,
  ) => {
    let best: { field: SearchHit["field"]; text: string; score: number } | null = null;
    let distinctAll = new Set<string>();
    let score = 0;
    for (const [field, text, weight] of fields) {
      if (!text) continue;
      const c = countHits(text, re, ts);
      if (!c.total) continue;
      const s = (c.distinct * 10 + Math.min(c.total, 5)) * weight;
      score += s;
      for (const t of ts) if (new RegExp(`\\b${t}`, "i").test(text)) distinctAll.add(t);
      if (!best || s > best.score) best = { field, text, score: s };
    }
    if (!best) return;
    // Results that contain every term rank well above partial matches.
    if (distinctAll.size === ts.length) score += 100;
    hits.push({ hole, step, stepIndex, field: best.field, segments: highlight(best.text, re), score });
  };

  for (const hole of allHolesOf(store, hub)) {
    consider(hole, null, -1, [
      ["title", hole.title, 3],
      ["question", hole.question, 2],
    ]);
    hole.steps.forEach((step, i) => {
      if (step.kind === "note") {
        consider(hole, step, i, [["note", step.text, 1.2]]);
      } else {
        consider(hole, step, i, [
          ["quote", step.quote, 1.5],
          ["title", step.title, 1.2],
          ["attribution", [step.who, step.where].filter(Boolean).join(" · "), 1],
          ["context", [step.contextBefore, step.contextAfter].filter(Boolean).join(" … "), 0.6],
        ]);
      }
    });
  }
  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, limit);
}
