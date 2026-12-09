import { describe, it } from 'vitest';
import { buildTestCases } from './suite.js';

const cases = buildTestCases();
const suites = new Map<string, typeof cases>();

for (const testCase of cases) {
  const list = suites.get(testCase.suite) ?? [];
  list.push(testCase);
  suites.set(testCase.suite, list);
}

for (const [suiteName, suiteCases] of suites) {
  describe(suiteName, () => {
    for (const testCase of suiteCases) {
      it(testCase.name, () => {
        testCase.run();
      });
    }
  });
}
