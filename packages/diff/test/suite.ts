import {
  diffWords,
  formatElapsedTime,
  reconstructNewer,
  reconstructOlder,
  tokenize,
} from '../src/index.js';
import type { Token, WordDiffResult } from '../src/types.js';
import { DIFF_FIXTURES } from './fixtures.js';
import type { DiffFixture } from './fixtures.js';
import { isSubsequence, referenceLcs } from './reference-lcs.js';

export interface TestCase {
  readonly suite: string;
  readonly name: string;
  readonly run: () => void;
}

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function assertEqual<T>(actual: T, expected: T, label: string): void {
  if (actual !== expected) {
    throw new Error(
      `Assertion failed (${label}):\n  expected: ${JSON.stringify(expected)}\n  actual:   ${JSON.stringify(actual)}`,
    );
  }
}

function assertClose(actual: number, expected: number, eps: number, label: string): void {
  if (Math.abs(actual - expected) > eps) {
    throw new Error(
      `Assertion failed (${label}): expected ${expected} (+/- ${eps}), got ${actual}`,
    );
  }
}

function assertDeepEqual(actual: unknown, expected: unknown, label: string): void {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) {
    throw new Error(`Assertion failed (${label}):\n  expected: ${b}\n  actual:   ${a}`);
  }
}

function extractNonWsTokens(text: string): Token[] {
  return tokenize(text).filter((t) => t.kind !== 'whitespace');
}

function verifyCoreInvariants(
  olderText: string,
  newerText: string,
  result: WordDiffResult,
  label: string,
): void {
  // 1. Exact round-trip reconstruction
  assertEqual(reconstructOlder(result), olderText, `${label}: reconstructOlder`);
  assertEqual(reconstructNewer(result), newerText, `${label}: reconstructNewer`);

  // Also reconstruct directly from ops
  const olderFromOps = result.ops
    .filter((op) => op.type !== 'added')
    .map((op) => op.value)
    .join('');
  const newerFromOps = result.ops
    .filter((op) => op.type !== 'removed')
    .map((op) => op.value)
    .join('');
  assertEqual(olderFromOps, olderText, `${label}: older from ops`);
  assertEqual(newerFromOps, newerText, `${label}: newer from ops`);

  // 2. Non-empty ops and coalescing invariants
  for (let i = 0; i < result.ops.length; i++) {
    const op = result.ops[i]!;
    assert(op.value.length > 0, `${label}: ops[${i}] must be non-empty`);
    if (i > 0) {
      assert(
        result.ops[i - 1]!.type !== op.type,
        `${label}: adjacent ops[${i - 1}] and ops[${i}] should be coalesced`,
      );
    }
  }
  for (let i = 0; i < result.olderTokens.length; i++) {
    const tok = result.olderTokens[i]!;
    assert(tok.value.length > 0, `${label}: olderTokens[${i}] must be non-empty`);
    if (i > 0) {
      assert(
        result.olderTokens[i - 1]!.type !== tok.type,
        `${label}: adjacent olderTokens should be coalesced`,
      );
    }
  }
  for (let i = 0; i < result.newerTokens.length; i++) {
    const tok = result.newerTokens[i]!;
    assert(tok.value.length > 0, `${label}: newerTokens[${i}] must be non-empty`);
    if (i > 0) {
      assert(
        result.newerTokens[i - 1]!.type !== tok.type,
        `${label}: adjacent newerTokens should be coalesced`,
      );
    }
  }

  // 3. Stats range and formula consistency
  const { addedWords, removedWords, unchangedWords, changeRatio } = result.stats;
  assert(addedWords >= 0, `${label}: addedWords >= 0`);
  assert(removedWords >= 0, `${label}: removedWords >= 0`);
  assert(unchangedWords >= 0, `${label}: unchangedWords >= 0`);
  assert(changeRatio >= 0 && changeRatio <= 1, `${label}: changeRatio in [0, 1]`);

  const olderWordCount = tokenize(olderText).filter((t) => t.kind === 'word').length;
  const newerWordCount = tokenize(newerText).filter((t) => t.kind === 'word').length;
  assertEqual(
    unchangedWords + removedWords,
    olderWordCount,
    `${label}: unchangedWords + removedWords === olderWordCount`,
  );
  assertEqual(
    unchangedWords + addedWords,
    newerWordCount,
    `${label}: unchangedWords + addedWords === newerWordCount`,
  );

  const denom = 2 * unchangedWords + addedWords + removedWords;
  const expectedRatio = denom === 0 ? 0 : (addedWords + removedWords) / denom;
  assertClose(changeRatio, expectedRatio, 1e-12, `${label}: changeRatio formula`);
}

function verifyFixtureAgainstReferenceLcs(fixture: DiffFixture): void {
  const result = diffWords(fixture.olderText, fixture.newerText);
  verifyCoreInvariants(fixture.olderText, fixture.newerText, result, fixture.id);

  // Determinism check
  const secondRun = diffWords(fixture.olderText, fixture.newerText);
  assertDeepEqual(secondRun, result, `${fixture.id}: deterministic output`);

  // Independent reference LCS oracle verification
  const olderNonWs = extractNonWsTokens(fixture.olderText);
  const newerNonWs = extractNonWsTokens(fixture.newerText);
  const oracle = referenceLcs(olderNonWs, newerNonWs);

  const equalNonWsValues: string[] = [];
  let equalWordCount = 0;
  for (const op of result.ops) {
    if (op.type === 'equal') {
      const toks = extractNonWsTokens(op.value);
      for (const tok of toks) {
        equalNonWsValues.push(tok.value);
        if (tok.kind === 'word') {
          equalWordCount++;
        }
      }
    }
  }

  assert(
    isSubsequence(
      equalNonWsValues,
      olderNonWs.map((t) => t.value),
    ),
    `${fixture.id}: equal tokens form a valid subsequence of olderText`,
  );
  assert(
    isSubsequence(
      equalNonWsValues,
      newerNonWs.map((t) => t.value),
    ),
    `${fixture.id}: equal tokens form a valid subsequence of newerText`,
  );
  assertEqual(
    equalNonWsValues.length,
    oracle.length,
    `${fixture.id}: matches exact optimal reference LCS length`,
  );
  assertEqual(
    equalWordCount,
    oracle.maxMatchedWords,
    `${fixture.id}: achieves optimal matched word count among LCS solutions`,
  );
  assertEqual(
    result.stats.unchangedWords,
    oracle.maxMatchedWords,
    `${fixture.id}: stats.unchangedWords matches reference LCS word count`,
  );

  // Symmetry check: swapping older & newer swaps added/removed and preserves unchangedWords
  const reversed = diffWords(fixture.newerText, fixture.olderText);
  verifyCoreInvariants(fixture.newerText, fixture.olderText, reversed, `${fixture.id} (reversed)`);
  assertEqual(
    reversed.stats.unchangedWords,
    result.stats.unchangedWords,
    `${fixture.id}: symmetry unchangedWords`,
  );
  assertEqual(
    reversed.stats.addedWords,
    result.stats.removedWords,
    `${fixture.id}: symmetry added/removed`,
  );
  assertEqual(
    reversed.stats.removedWords,
    result.stats.addedWords,
    `${fixture.id}: symmetry removed/added`,
  );
  assertClose(
    reversed.stats.changeRatio,
    result.stats.changeRatio,
    1e-12,
    `${fixture.id}: symmetry changeRatio`,
  );

  // Fixture-specific expectations
  const exp = fixture.expectations;
  if (exp !== undefined) {
    if (exp.identical) {
      assert(
        result.ops.every((op) => op.type === 'equal'),
        `${fixture.id}: identical texts must produce only equal ops`,
      );
    }
    if (exp.minUnchangedWords !== undefined) {
      assert(
        result.stats.unchangedWords >= exp.minUnchangedWords,
        `${fixture.id}: expected >= ${exp.minUnchangedWords} unchanged words, got ${result.stats.unchangedWords}`,
      );
    }
    if (exp.maxUnchangedWords !== undefined) {
      assert(
        result.stats.unchangedWords <= exp.maxUnchangedWords,
        `${fixture.id}: expected <= ${exp.maxUnchangedWords} unchanged words, got ${result.stats.unchangedWords}`,
      );
    }
    if (exp.expectedAddedWords !== undefined) {
      assertEqual(result.stats.addedWords, exp.expectedAddedWords, `${fixture.id}: addedWords`);
    }
    if (exp.expectedRemovedWords !== undefined) {
      assertEqual(
        result.stats.removedWords,
        exp.expectedRemovedWords,
        `${fixture.id}: removedWords`,
      );
    }
    if (exp.expectedUnchangedWords !== undefined) {
      assertEqual(
        result.stats.unchangedWords,
        exp.expectedUnchangedWords,
        `${fixture.id}: unchangedWords`,
      );
    }
    if (exp.expectedChangeRatio !== undefined) {
      assertClose(
        result.stats.changeRatio,
        exp.expectedChangeRatio,
        1e-12,
        `${fixture.id}: changeRatio`,
      );
    }
  }

  // Optional elapsed time check when dates are attached to the fixture
  if (
    fixture.olderDate !== undefined &&
    fixture.newerDate !== undefined &&
    fixture.expectedElapsed !== undefined
  ) {
    assertEqual(
      formatElapsedTime(fixture.olderDate, fixture.newerDate),
      fixture.expectedElapsed,
      `${fixture.id}: formatElapsedTime`,
    );
  }
}

export function buildTestCases(): TestCase[] {
  const cases: TestCase[] = [];

  // 1. All 22 Reference Fixtures (Acceptance Test C2)
  cases.push({
    suite: 'Acceptance Test C2 — Reference Fixtures',
    name: 'includes at least 20 distinct reference fixture pairs',
    run: () => {
      assert(
        DIFF_FIXTURES.length >= 20,
        `Expected >= 20 fixtures, found ${DIFF_FIXTURES.length}`,
      );
      const ids = new Set(DIFF_FIXTURES.map((f) => f.id));
      assertEqual(ids.size, DIFF_FIXTURES.length, 'fixture IDs must be unique');
    },
  });

  for (const fixture of DIFF_FIXTURES) {
    cases.push({
      suite: 'Acceptance Test C2 — Reference Fixtures',
      name: `[${fixture.id}] ${fixture.description}`,
      run: () => verifyFixtureAgainstReferenceLcs(fixture),
    });
  }

  // 2. Tokenizer & Edge Cases
  cases.push({
    suite: 'Tokenizer & Edge Cases',
    name: 'keeps contractions intact while separating surrounding quotes and punctuation',
    run: () => {
      const tokens = tokenize(`"We don't accept 'fair-market' rents," Sen. Calloway’s aide said.`);
      const words = tokens.filter((t) => t.kind === 'word').map((t) => t.value);
      assertDeepEqual(
        words,
        ['We', "don't", 'accept', 'fair', 'market', 'rents', 'Sen', 'Calloway’s', 'aide', 'said'],
        'tokenized words',
      );
      assertEqual(
        tokens.map((t) => t.value).join(''),
        `"We don't accept 'fair-market' rents," Sen. Calloway’s aide said.`,
        'lossless tokenizer join',
      );
    },
  });

  cases.push({
    suite: 'Tokenizer & Edge Cases',
    name: 'prefers matching real words over punctuation on equal-length LCS ties',
    run: () => {
      const forward = diffWords('. housing', 'housing .');
      const backward = diffWords('housing .', '. housing');
      assertEqual(forward.stats.unchangedWords, 1, 'forward matches word "housing"');
      assertEqual(backward.stats.unchangedWords, 1, 'backward matches word "housing"');
      verifyCoreInvariants('. housing', 'housing .', forward, 'word-over-punct forward');
      verifyCoreInvariants('housing .', '. housing', backward, 'word-over-punct backward');
    },
  });

  cases.push({
    suite: 'Tokenizer & Edge Cases',
    name: 'handles whitespace-only diffs losslessly',
    run: () => {
      const a = diffWords('   ', ' ');
      verifyCoreInvariants('   ', ' ', a, 'whitespace shrink');
      assertEqual(a.stats.changeRatio, 0, 'whitespace-only changeRatio');

      const b = diffWords('  \n\t', '  \n\t');
      verifyCoreInvariants('  \n\t', '  \n\t', b, 'whitespace identical');
      assertEqual(b.ops.length, 1, 'single equal op');
    },
  });

  cases.push({
    suite: 'Tokenizer & Edge Cases',
    name: 'handles emoji / astral Unicode surrogate pairs without splitting code points',
    run: () => {
      const older = 'Policy briefing 🏛️: rent caps passed ✅.';
      const newer = 'Policy briefing 🏛️: rent caps amended 📝.';
      const res = diffWords(older, newer);
      verifyCoreInvariants(older, newer, res, 'unicode surrogate pairs');
      assertEqual(res.stats.unchangedWords, 4, 'unchanged words');
      assertEqual(res.stats.removedWords, 1, 'removed words');
      assertEqual(res.stats.addedWords, 1, 'added words');
    },
  });

  cases.push({
    suite: 'Tokenizer & Edge Cases',
    name: 'emits removals before additions cleanly for in-place word replacements',
    run: () => {
      const res = diffWords('We must ban software.', 'We should allow software.');
      verifyCoreInvariants('We must ban software.', 'We should allow software.', res, 'replacement');
      assertDeepEqual(
        res.ops,
        [
          { type: 'equal', value: 'We ' },
          { type: 'removed', value: 'must ban' },
          { type: 'added', value: 'should allow' },
          { type: 'equal', value: ' software.' },
        ],
        'clean coalesced replacement ops',
      );
      assertDeepEqual(
        res.olderTokens,
        [
          { type: 'equal', value: 'We ' },
          { type: 'removed', value: 'must ban' },
          { type: 'equal', value: ' software.' },
        ],
        'olderTokens',
      );
      assertDeepEqual(
        res.newerTokens,
        [
          { type: 'equal', value: 'We ' },
          { type: 'added', value: 'should allow' },
          { type: 'equal', value: ' software.' },
        ],
        'newerTokens',
      );
    },
  });

  // 3. Huge-Input Safeguards & Performance
  cases.push({
    suite: 'Huge-Input Performance & Safeguards',
    name: 'handles 4,000-word transcript with scattered edits quickly via Patience anchors',
    run: () => {
      const olderSentences: string[] = [];
      const newerSentences: string[] = [];
      for (let i = 0; i < 400; i++) {
        const base = `Record item ${i}: Senator Calloway testified on housing clause ${i * 7} with docket ref DOC${i}.`;
        olderSentences.push(base);
        if (i % 40 === 10) {
          newerSentences.push(
            `Record item ${i}: Senator Calloway revised housing clause ${i * 7} under amended docket ref DOC${i}.`,
          );
        } else {
          newerSentences.push(base);
        }
      }
      const older = olderSentences.join('\n');
      const newer = newerSentences.join('\n');

      const start = Date.now();
      // Deliberately tighten matrix cell cap to exercise the Patience anchor splitter
      const result = diffWords(older, newer, { maxMatrixCells: 50_000 });
      const elapsedMs = Date.now() - start;

      verifyCoreInvariants(older, newer, result, 'large-transcript');
      assert(elapsedMs < 2000, `Expected < 2000ms, took ${elapsedMs}ms`);
      assert(
        result.stats.unchangedWords > 4500,
        `Expected most words unchanged, got ${result.stats.unchangedWords}`,
      );
    },
  });

  cases.push({
    suite: 'Huge-Input Performance & Safeguards',
    name: 'handles pathological highly-repetitive large text without OOM via windowed fallback',
    run: () => {
      const older = `${'alpha beta gamma delta '.repeat(600)}end-old`;
      const newer = `start-new ${'alpha beta epsilon delta '.repeat(600)}`;

      const start = Date.now();
      const result = diffWords(older, newer, { maxMatrixCells: 50_000 });
      const elapsedMs = Date.now() - start;

      verifyCoreInvariants(older, newer, result, 'pathological-repetitive');
      assert(elapsedMs < 2000, `Expected < 2000ms, took ${elapsedMs}ms`);
      assert(result.stats.unchangedWords >= 1500, 'preserves majority of repeated words');
    },
  });

  // 4. formatElapsedTime
  const elapsedCases: Array<[string, string, string]> = [
    ['2021-04-12', '2024-11-18', '3 yrs, 7 mos'],
    ['2023-02-14', '2024-04-20', '1 yr, 2 mos'],
    ['2023-02-14', '2024-03-14', '1 yr, 1 mo'],
    ['2023-01-15', '2024-01-15', '1 yr'],
    ['2022-01-15', '2024-01-15', '2 yrs'],
    ['2024-01-10', '2024-05-14', '4 mos'],
    ['2024-01-10', '2024-02-10', '1 mo'],
    ['2024-03-01', '2024-03-13', '12 days'],
    ['2024-03-01', '2024-03-02', '1 day'],
    ['2024-05-10', '2024-05-10', 'Same day'],
    // Month-end & leap-year boundaries
    ['2024-01-31', '2024-02-28', '28 days'],
    ['2024-01-31', '2024-02-29', '29 days'],
    ['2024-01-31', '2024-03-01', '1 mo'],
    ['2023-01-31', '2023-03-01', '1 mo'],
    ['2020-02-29', '2024-02-29', '4 yrs'],
    // Full ISO timestamps (UTC calendar dates)
    ['2021-04-12T16:30:00Z', '2024-11-18T08:15:00.000Z', '3 yrs, 7 mos'],
    ['2024-05-10T01:00:00Z', '2024-05-10T23:59:59Z', 'Same day'],
    // Reversed chronological order (order-independent)
    ['2024-11-18', '2021-04-12', '3 yrs, 7 mos'],
    ['2024-03-13', '2024-03-01', '12 days'],
  ];

  for (const [older, newer, expected] of elapsedCases) {
    cases.push({
      suite: 'formatElapsedTime',
      name: `${older} -> ${newer} === "${expected}"`,
      run: () => {
        assertEqual(formatElapsedTime(older, newer), expected, `${older} -> ${newer}`);
      },
    });
  }

  cases.push({
    suite: 'formatElapsedTime',
    name: 'throws RangeError on invalid ISO or overflow calendar dates',
    run: () => {
      for (const bad of ['not-a-date', '2024-02-30', '2023-02-29', '2024-13-01']) {
        let threw = false;
        try {
          formatElapsedTime(bad, '2024-05-01');
        } catch (err) {
          threw = err instanceof RangeError;
        }
        assert(threw, `Expected RangeError for invalid date "${bad}"`);
      }
    },
  });

  return cases;
}
