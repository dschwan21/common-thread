import type { Token } from './types.js';

export interface LcsMatch {
  readonly olderIdx: number;
  readonly newerIdx: number;
}

export const DEFAULT_MAX_MATRIX_CELLS = 4_000_000;
const MAX_PACKED_MIN_DIM = 32_767;
const COUNT_SHIFT = 15;
const MATCH_WORD_INCREMENT = (1 << COUNT_SHIFT) | 1;
const MATCH_NON_WORD_INCREMENT = 1 << COUNT_SHIFT;

/**
 * Computes a deterministic Longest Common Subsequence (LCS) match list between
 * two token arrays.
 *
 * Strategy:
 * 1. Trim exact common prefix and suffix (100% lossless LCS optimization).
 * 2. Handle trivial lengths (0 or 1) in O(n) time and O(1) memory.
 * 3. When the trimmed core fits within `maxMatrixCells` (default 4M cells,
 *    ~16 MB flat Int32Array), run exact suffix dynamic programming maximizing
 *    `(lcsTokenCount, matchedWordCount)` lexicographically, with deterministic
 *    removals-before-additions backtracking.
 * 4. For very large cores exceeding `maxMatrixCells`, apply Patience unique-token
 *    LIS anchor splitting recursively, falling back to bounded proportional
 *    exact-DP windows when no unique anchors exist.
 */
export function computeLcsMatches(
  older: readonly Token[],
  newer: readonly Token[],
  maxMatrixCells: number = DEFAULT_MAX_MATRIX_CELLS,
): LcsMatch[] {
  const budget = Math.max(10_000, Math.floor(maxMatrixCells));
  const out: LcsMatch[] = [];
  solveRange(older, 0, older.length, newer, 0, newer.length, budget, out);
  return out;
}

function solveRange(
  older: readonly Token[],
  oStart: number,
  oEnd: number,
  newer: readonly Token[],
  nStart: number,
  nEnd: number,
  maxMatrixCells: number,
  out: LcsMatch[],
): void {
  // 1. Exact common prefix trim
  let os = oStart;
  let ns = nStart;
  while (os < oEnd && ns < nEnd && older[os]!.value === newer[ns]!.value) {
    out.push({ olderIdx: os, newerIdx: ns });
    os++;
    ns++;
  }

  // 2. Exact common suffix trim
  let oe = oEnd;
  let ne = nEnd;
  const suffixMatches: LcsMatch[] = [];
  while (oe > os && ne > ns && older[oe - 1]!.value === newer[ne - 1]!.value) {
    oe--;
    ne--;
    suffixMatches.push({ olderIdx: oe, newerIdx: ne });
  }

  const m = oe - os;
  const n = ne - ns;

  if (m === 0 || n === 0) {
    // Nothing left in the core
  } else if (m === 1) {
    const target = older[os]!.value;
    for (let j = ns; j < ne; j++) {
      if (newer[j]!.value === target) {
        out.push({ olderIdx: os, newerIdx: j });
        break;
      }
    }
  } else if (n === 1) {
    const target = newer[ns]!.value;
    for (let i = os; i < oe; i++) {
      if (older[i]!.value === target) {
        out.push({ olderIdx: i, newerIdx: ns });
        break;
      }
    }
  } else if (m * n <= maxMatrixCells && Math.min(m, n) <= MAX_PACKED_MIN_DIM) {
    exactDpLcs(older, os, oe, newer, ns, ne, out);
  } else {
    solveLargeRange(older, os, oe, newer, ns, ne, maxMatrixCells, out);
  }

  for (let k = suffixMatches.length - 1; k >= 0; k--) {
    out.push(suffixMatches[k]!);
  }
}

/**
 * Exact suffix dynamic programming LCS over `older[os..oe)` and `newer[ns..ne)`.
 *
 * Each cell packs `(lcsCount << 15) | matchedWordCount` into a single 32-bit
 * signed integer. Because `matchedWordCount <= lcsCount <= min(m, n) <= 32767`,
 * the low 15 bits never overflow into the high bits, so `Math.max` maximizes
 * true LCS length first and prefers matching real words over punctuation on ties.
 */
function exactDpLcs(
  older: readonly Token[],
  os: number,
  oe: number,
  newer: readonly Token[],
  ns: number,
  ne: number,
  out: LcsMatch[],
): void {
  const m = oe - os;
  const n = ne - ns;
  const cols = n + 1;
  const dp = new Int32Array((m + 1) * cols);

  for (let i = m - 1; i >= 0; i--) {
    const oTok = older[os + i]!;
    const oVal = oTok.value;
    const inc = oTok.kind === 'word' ? MATCH_WORD_INCREMENT : MATCH_NON_WORD_INCREMENT;
    const rowOffset = i * cols;
    const nextRowOffset = (i + 1) * cols;

    for (let j = n - 1; j >= 0; j--) {
      if (oVal === newer[ns + j]!.value) {
        dp[rowOffset + j] = dp[nextRowOffset + j + 1]! + inc;
      } else {
        const down = dp[nextRowOffset + j]!;
        const right = dp[rowOffset + j + 1]!;
        dp[rowOffset + j] = down >= right ? down : right;
      }
    }
  }

  // Forward deterministic backtrack:
  // On equal scores, prefer advancing `i` (emitting removals before additions).
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (older[os + i]!.value === newer[ns + j]!.value) {
      out.push({ olderIdx: os + i, newerIdx: ns + j });
      i++;
      j++;
    } else if (dp[(i + 1) * cols + j]! >= dp[i * cols + (j + 1)]!) {
      i++;
    } else {
      j++;
    }
  }
}

/**
 * Divide-and-conquer fallback for very large cores exceeding `maxMatrixCells`:
 * 1. Find tokens appearing exactly once in both slices and extract their
 *    Longest Increasing Subsequence (Patience anchors) in O(K log K).
 * 2. Recursively solve the intervals between anchors.
 * 3. If no unique anchors exist (e.g. heavily repeated tokens), split into
 *    proportional bounded windows and run exact DP on each window.
 */
function solveLargeRange(
  older: readonly Token[],
  os: number,
  oe: number,
  newer: readonly Token[],
  ns: number,
  ne: number,
  maxMatrixCells: number,
  out: LcsMatch[],
): void {
  const m = oe - os;
  const n = ne - ns;
  const anchors = findUniquePatienceAnchors(older, os, oe, newer, ns, ne);

  if (anchors.length > 0 && isBalancedAnchorSplit(anchors, os, oe, ns, ne)) {
    let curO = os;
    let curN = ns;
    for (let k = 0; k < anchors.length; k++) {
      const anchor = anchors[k]!;
      solveRange(older, curO, anchor.olderIdx, newer, curN, anchor.newerIdx, maxMatrixCells, out);
      out.push(anchor);
      curO = anchor.olderIdx + 1;
      curN = anchor.newerIdx + 1;
    }
    solveRange(older, curO, oe, newer, curN, ne, maxMatrixCells, out);
    return;
  }

  // Proportional windowed fallback when no well-balanced unique anchors exist
  let numChunks = Math.max(
    2,
    Math.ceil(Math.sqrt((m * n) / maxMatrixCells)),
    Math.ceil(Math.min(m, n) / MAX_PACKED_MIN_DIM),
  );
  while (
    Math.ceil(m / numChunks) * Math.ceil(n / numChunks) > maxMatrixCells ||
    Math.min(Math.ceil(m / numChunks), Math.ceil(n / numChunks)) > MAX_PACKED_MIN_DIM
  ) {
    numChunks++;
  }

  for (let c = 0; c < numChunks; c++) {
    const chunkOs = os + Math.floor((c * m) / numChunks);
    const chunkOe = os + Math.floor(((c + 1) * m) / numChunks);
    const chunkNs = ns + Math.floor((c * n) / numChunks);
    const chunkNe = ns + Math.floor(((c + 1) * n) / numChunks);
    if (chunkOs < chunkOe && chunkNs < chunkNe) {
      solveRange(older, chunkOs, chunkOe, newer, chunkNs, chunkNe, maxMatrixCells, out);
    }
  }
}

/**
 * Ensures unique Patience anchors don't collapse alignment capacity (e.g. a single
 * accidental unique token at the end of `older` and start of `newer`).
 */
function isBalancedAnchorSplit(
  anchors: readonly LcsMatch[],
  os: number,
  oe: number,
  ns: number,
  ne: number,
): boolean {
  let capacity = anchors.length;
  let curO = os;
  let curN = ns;
  for (let k = 0; k < anchors.length; k++) {
    const anchor = anchors[k]!;
    capacity += Math.min(anchor.olderIdx - curO, anchor.newerIdx - curN);
    curO = anchor.olderIdx + 1;
    curN = anchor.newerIdx + 1;
  }
  capacity += Math.min(oe - curO, ne - curN);
  return capacity >= 0.5 * Math.min(oe - os, ne - ns);
}

function findUniquePatienceAnchors(
  older: readonly Token[],
  os: number,
  oe: number,
  newer: readonly Token[],
  ns: number,
  ne: number,
): LcsMatch[] {
  // Consider only word tokens as unique anchors so stray punctuation cannot split large slices.
  // Store index if seen once, or -1 if seen more than once.
  const olderUnique = new Map<string, number>();
  for (let i = os; i < oe; i++) {
    const tok = older[i]!;
    if (tok.kind !== 'word') {
      continue;
    }
    const prev = olderUnique.get(tok.value);
    if (prev === undefined) {
      olderUnique.set(tok.value, i);
    } else if (prev !== -1) {
      olderUnique.set(tok.value, -1);
    }
  }

  const newerUnique = new Map<string, number>();
  for (let j = ns; j < ne; j++) {
    const tok = newer[j]!;
    if (tok.kind !== 'word') {
      continue;
    }
    const oIdx = olderUnique.get(tok.value);
    if (oIdx === undefined || oIdx === -1) {
      continue;
    }
    const prev = newerUnique.get(tok.value);
    if (prev === undefined) {
      newerUnique.set(tok.value, j);
    } else if (prev !== -1) {
      newerUnique.set(tok.value, -1);
    }
  }

  const candidates: LcsMatch[] = [];
  for (let i = os; i < oe; i++) {
    const tok = older[i]!;
    if (tok.kind !== 'word') {
      continue;
    }
    if (olderUnique.get(tok.value) !== i) {
      continue;
    }
    const nIdx = newerUnique.get(tok.value);
    if (nIdx !== undefined && nIdx !== -1) {
      candidates.push({ olderIdx: i, newerIdx: nIdx });
    }
  }

  if (candidates.length <= 1) {
    return candidates;
  }

  // O(K log K) Longest Increasing Subsequence by newerIdx
  const tails: number[] = [];
  const prevIdx = new Int32Array(candidates.length);
  prevIdx.fill(-1);

  for (let i = 0; i < candidates.length; i++) {
    const targetN = candidates[i]!.newerIdx;
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (candidates[tails[mid]!]!.newerIdx < targetN) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    if (lo > 0) {
      prevIdx[i] = tails[lo - 1]!;
    }
    tails[lo] = i;
  }

  const lis: LcsMatch[] = [];
  let cursor = tails.length > 0 ? tails[tails.length - 1]! : -1;
  while (cursor !== -1) {
    lis.push(candidates[cursor]!);
    cursor = prevIdx[cursor]!;
  }
  lis.reverse();
  return lis;
}
