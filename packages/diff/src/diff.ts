import { computeLcsMatches, DEFAULT_MAX_MATRIX_CELLS } from './lcs.js';
import { countWordTokens, tokenize } from './tokenizer.js';
import type {
  DiffOp,
  DiffOpType,
  DiffOptions,
  NewerDiffToken,
  OlderDiffToken,
  Token,
  WordDiffResult,
  WordDiffStats,
} from './types.js';

interface WordCounters {
  addedWords: number;
  removedWords: number;
  unchangedWords: number;
}

/**
 * Computes a deterministic, lossless word-level Longest Common Subsequence diff
 * between `olderText` and `newerText`.
 *
 * - Runs true LCS on non-whitespace tokens (words and punctuation) so spaces
 *   between completely different phrases never fragment strikethroughs/highlights.
 * - Re-attaches inter-anchor whitespace losslessly so
 *   `reconstructOlder(result) === olderText` and
 *   `reconstructNewer(result) === newerText` always hold exactly.
 */
export function diffWords(
  olderText: string,
  newerText: string,
  options?: DiffOptions,
): WordDiffResult {
  if (olderText === newerText) {
    if (olderText.length === 0) {
      return {
        ops: [],
        olderTokens: [],
        newerTokens: [],
        stats: buildStats(0, 0, 0),
      };
    }
    const unchangedWords = countWordTokens(tokenize(olderText));
    return {
      ops: [{ type: 'equal', value: olderText }],
      olderTokens: [{ type: 'equal', value: olderText }],
      newerTokens: [{ type: 'equal', value: olderText }],
      stats: buildStats(0, 0, unchangedWords),
    };
  }

  if (olderText.length === 0) {
    const addedWords = countWordTokens(tokenize(newerText));
    return {
      ops: [{ type: 'added', value: newerText }],
      olderTokens: [],
      newerTokens: [{ type: 'added', value: newerText }],
      stats: buildStats(addedWords, 0, 0),
    };
  }

  if (newerText.length === 0) {
    const removedWords = countWordTokens(tokenize(olderText));
    return {
      ops: [{ type: 'removed', value: olderText }],
      olderTokens: [{ type: 'removed', value: olderText }],
      newerTokens: [],
      stats: buildStats(0, removedWords, 0),
    };
  }

  const olderAll = tokenize(olderText);
  const newerAll = tokenize(newerText);

  const olderNonWs: Token[] = [];
  const olderFullIndices: number[] = [];
  for (let i = 0; i < olderAll.length; i++) {
    const tok = olderAll[i]!;
    if (tok.kind !== 'whitespace') {
      olderNonWs.push(tok);
      olderFullIndices.push(i);
    }
  }

  const newerNonWs: Token[] = [];
  const newerFullIndices: number[] = [];
  for (let j = 0; j < newerAll.length; j++) {
    const tok = newerAll[j]!;
    if (tok.kind !== 'whitespace') {
      newerNonWs.push(tok);
      newerFullIndices.push(j);
    }
  }

  const maxMatrixCells = options?.maxMatrixCells ?? DEFAULT_MAX_MATRIX_CELLS;
  const matches = computeLcsMatches(olderNonWs, newerNonWs, maxMatrixCells);

  const ops: DiffOp[] = [];
  const counters: WordCounters = {
    addedWords: 0,
    removedWords: 0,
    unchangedWords: 0,
  };

  let prevOlderFull = 0;
  let prevNewerFull = 0;

  for (let m = 0; m < matches.length; m++) {
    const match = matches[m]!;
    const oFull = olderFullIndices[match.olderIdx]!;
    const nFull = newerFullIndices[match.newerIdx]!;

    emitGapOps(olderAll, prevOlderFull, oFull, newerAll, prevNewerFull, nFull, ops, counters);

    const anchor = olderAll[oFull]!;
    pushCoalescedOp(ops, 'equal', anchor.value);
    if (anchor.kind === 'word') {
      counters.unchangedWords++;
    }

    prevOlderFull = oFull + 1;
    prevNewerFull = nFull + 1;
  }

  emitGapOps(
    olderAll,
    prevOlderFull,
    olderAll.length,
    newerAll,
    prevNewerFull,
    newerAll.length,
    ops,
    counters,
  );

  const olderTokens = projectOlderTokens(ops);
  const newerTokens = projectNewerTokens(ops);
  const stats = buildStats(
    counters.addedWords,
    counters.removedWords,
    counters.unchangedWords,
  );

  return {
    ops,
    olderTokens,
    newerTokens,
    stats,
  };
}

/**
 * Reconstructs the exact original `olderText` from a `WordDiffResult`.
 */
export function reconstructOlder(result: WordDiffResult): string {
  let out = '';
  for (let i = 0; i < result.olderTokens.length; i++) {
    out += result.olderTokens[i]!.value;
  }
  return out;
}

/**
 * Reconstructs the exact original `newerText` from a `WordDiffResult`.
 */
export function reconstructNewer(result: WordDiffResult): string {
  let out = '';
  for (let i = 0; i < result.newerTokens.length; i++) {
    out += result.newerTokens[i]!.value;
  }
  return out;
}

function emitGapOps(
  olderAll: readonly Token[],
  oStart: number,
  oEnd: number,
  newerAll: readonly Token[],
  nStart: number,
  nEnd: number,
  ops: DiffOp[],
  counters: WordCounters,
): void {
  let os = oStart;
  let ns = nStart;
  let oe = oEnd;
  let ne = nEnd;

  // Preserve leading identical whitespace as equal
  while (
    os < oe &&
    ns < ne &&
    olderAll[os]!.kind === 'whitespace' &&
    newerAll[ns]!.kind === 'whitespace' &&
    olderAll[os]!.value === newerAll[ns]!.value
  ) {
    pushCoalescedOp(ops, 'equal', olderAll[os]!.value);
    os++;
    ns++;
  }

  // Preserve trailing identical whitespace as equal (without overlapping leading)
  const trailingEqual: string[] = [];
  while (
    oe > os &&
    ne > ns &&
    olderAll[oe - 1]!.kind === 'whitespace' &&
    newerAll[ne - 1]!.kind === 'whitespace' &&
    olderAll[oe - 1]!.value === newerAll[ne - 1]!.value
  ) {
    trailingEqual.push(olderAll[oe - 1]!.value);
    oe--;
    ne--;
  }

  // Emit unmatched older tokens as removed
  for (let i = os; i < oe; i++) {
    const tok = olderAll[i]!;
    pushCoalescedOp(ops, 'removed', tok.value);
    if (tok.kind === 'word') {
      counters.removedWords++;
    }
  }

  // Emit unmatched newer tokens as added
  for (let j = ns; j < ne; j++) {
    const tok = newerAll[j]!;
    pushCoalescedOp(ops, 'added', tok.value);
    if (tok.kind === 'word') {
      counters.addedWords++;
    }
  }

  // Emit trailing identical whitespace in original forward order
  for (let k = trailingEqual.length - 1; k >= 0; k--) {
    pushCoalescedOp(ops, 'equal', trailingEqual[k]!);
  }
}

function pushCoalescedOp(ops: DiffOp[], type: DiffOpType, value: string): void {
  if (value.length === 0) {
    return;
  }
  const last = ops[ops.length - 1];
  if (last !== undefined && last.type === type) {
    ops[ops.length - 1] = { type, value: last.value + value };
  } else {
    ops.push({ type, value });
  }
}

function projectOlderTokens(ops: readonly DiffOp[]): OlderDiffToken[] {
  const result: OlderDiffToken[] = [];
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i]!;
    if (op.type === 'added') {
      continue;
    }
    const last = result[result.length - 1];
    if (last !== undefined && last.type === op.type) {
      result[result.length - 1] = { type: op.type, value: last.value + op.value };
    } else {
      result.push({ type: op.type, value: op.value });
    }
  }
  return result;
}

function projectNewerTokens(ops: readonly DiffOp[]): NewerDiffToken[] {
  const result: NewerDiffToken[] = [];
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i]!;
    if (op.type === 'removed') {
      continue;
    }
    const last = result[result.length - 1];
    if (last !== undefined && last.type === op.type) {
      result[result.length - 1] = { type: op.type, value: last.value + op.value };
    } else {
      result.push({ type: op.type, value: op.value });
    }
  }
  return result;
}

function buildStats(
  addedWords: number,
  removedWords: number,
  unchangedWords: number,
): WordDiffStats {
  const denominator = 2 * unchangedWords + addedWords + removedWords;
  const changeRatio = denominator === 0 ? 0 : (addedWords + removedWords) / denominator;
  return {
    addedWords,
    removedWords,
    unchangedWords,
    changeRatio,
  };
}
