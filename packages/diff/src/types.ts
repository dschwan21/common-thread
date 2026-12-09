export type TokenKind = 'word' | 'whitespace' | 'punctuation';

export interface Token {
  readonly kind: TokenKind;
  readonly value: string;
}

export type DiffOpType = 'equal' | 'removed' | 'added';

export interface DiffOp {
  readonly type: DiffOpType;
  readonly value: string;
}

export type OlderTokenType = 'equal' | 'removed';

export interface OlderDiffToken {
  readonly type: OlderTokenType;
  readonly value: string;
}

export type NewerTokenType = 'equal' | 'added';

export interface NewerDiffToken {
  readonly type: NewerTokenType;
  readonly value: string;
}

export interface WordDiffStats {
  /** Number of word tokens added in the newer text. */
  readonly addedWords: number;
  /** Number of word tokens removed from the older text. */
  readonly removedWords: number;
  /** Number of word tokens preserved across both texts. */
  readonly unchangedWords: number;
  /**
   * Symmetric word-level change ratio in [0, 1]:
   * `(addedWords + removedWords) / (2 * unchangedWords + addedWords + removedWords)`
   * (0 when texts have no word changes or contain no words; 1 when no words match).
   */
  readonly changeRatio: number;
}

export interface WordDiffResult {
  readonly ops: DiffOp[];
  readonly olderTokens: OlderDiffToken[];
  readonly newerTokens: NewerDiffToken[];
  readonly stats: WordDiffStats;
}

export interface DiffOptions {
  /**
   * Maximum DP matrix cell budget before engaging unique-anchor / windowed
   * divide-and-conquer so huge documents never OOM or stall.
   * Defaults to 4_000_000 (~16 MB Int32Array).
   */
  readonly maxMatrixCells?: number;
}
