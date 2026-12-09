import type { Token } from '../src/types.js';

export interface ReferenceLcsSummary {
  /** Exact mathematical length of the Longest Common Subsequence. */
  readonly length: number;
  /**
   * Maximum number of `'word'` tokens matched among all optimal LCS solutions
   * of length `length`.
   */
  readonly maxMatchedWords: number;
}

/**
 * Completely independent textbook 2D-array reference LCS implementation.
 * Uses zero bit-packing, zero prefix/suffix trimming, and zero windowing so it
 * serves as an unambiguous mathematical oracle for Acceptance Test C2.
 */
export function referenceLcs(
  older: readonly Token[],
  newer: readonly Token[],
): ReferenceLcsSummary {
  const m = older.length;
  const n = newer.length;

  const lenTable: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0),
  );
  const wordTable: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0),
  );

  for (let i = m - 1; i >= 0; i--) {
    const oTok = older[i]!;
    for (let j = n - 1; j >= 0; j--) {
      const nTok = newer[j]!;
      if (oTok.value === nTok.value) {
        lenTable[i]![j] = lenTable[i + 1]![j + 1]! + 1;
        wordTable[i]![j] = wordTable[i + 1]![j + 1]! + (oTok.kind === 'word' ? 1 : 0);
      } else {
        const downLen = lenTable[i + 1]![j]!;
        const rightLen = lenTable[i]![j + 1]!;
        if (downLen > rightLen) {
          lenTable[i]![j] = downLen;
          wordTable[i]![j] = wordTable[i + 1]![j]!;
        } else if (rightLen > downLen) {
          lenTable[i]![j] = rightLen;
          wordTable[i]![j] = wordTable[i]![j + 1]!;
        } else {
          lenTable[i]![j] = downLen;
          wordTable[i]![j] = Math.max(wordTable[i + 1]![j]!, wordTable[i]![j + 1]!);
        }
      }
    }
  }

  return {
    length: lenTable[0]![0]!,
    maxMatchedWords: wordTable[0]![0]!,
  };
}

/**
 * Verifies that `candidate` is a valid subsequence of `sequence`.
 */
export function isSubsequence(
  candidate: readonly string[],
  sequence: readonly string[],
): boolean {
  let ci = 0;
  for (let si = 0; si < sequence.length && ci < candidate.length; si++) {
    if (sequence[si] === candidate[ci]) {
      ci++;
    }
  }
  return ci === candidate.length;
}
