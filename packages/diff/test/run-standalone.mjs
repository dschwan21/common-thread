/**
 * Zero-dependency standalone test runner for `@common-thread/diff`.
 *
 * Works directly with Node 22.6+/23+ (`node test/run-standalone.mjs`) without
 * needing Vitest or any installed `node_modules`, by mapping local `.js` ESM
 * specifiers to `.ts` files via `module.registerHooks` / custom loader hook.
 */
import { register } from 'node:module';

const loaderSource = `
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

export async function resolve(specifier, context, nextResolve) {
  if ((specifier.startsWith('./') || specifier.startsWith('../')) && specifier.endsWith('.js') && context.parentURL) {
    const candidate = new URL(specifier.slice(0, -3) + '.ts', context.parentURL);
    if (existsSync(fileURLToPath(candidate))) {
      return nextResolve(candidate.href, context);
    }
  }
  return nextResolve(specifier, context);
}
`;

register('data:text/javascript,' + encodeURIComponent(loaderSource));

const { buildTestCases } = await import('./suite.ts');

const cases = buildTestCases();
let passed = 0;
let failed = 0;
let currentSuite = '';

for (const testCase of cases) {
  if (testCase.suite !== currentSuite) {
    currentSuite = testCase.suite;
    console.log(`\n${currentSuite}`);
  }
  try {
    testCase.run();
    passed++;
    console.log(`  PASS  ${testCase.name}`);
  } catch (err) {
    failed++;
    console.error(`  FAIL  ${testCase.name}`);
    console.error(`        ${err instanceof Error ? err.message : String(err)}`);
  }
}

console.log(`\nSummary: ${passed} passed, ${failed} failed (${cases.length} total)`);
if (failed > 0) {
  process.exit(1);
}
