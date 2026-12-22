import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HELPER = pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), 'require-deps.mjs')).href;

// Runs a child test file that needs a dependency, with the gate set or not.
function runGated(present, gate) {
  const file = join(mkdtempSync(join(tmpdir(), 'require-deps-')), 'child.test.mjs');
  writeFileSync(file, `
    import { test } from 'node:test';
    import { missingDep } from ${JSON.stringify(HELPER)};
    const MISSING = missingDep('the widget', ${present});
    test('needs the widget', { skip: MISSING }, () => {});
  `);
  const env = { ...process.env };
  delete env.VL_REQUIRE_DEPS;
  delete env.NODE_TEST_CONTEXT;
  if (gate !== undefined) env.VL_REQUIRE_DEPS = gate;
  const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap', file], { env, encoding: 'utf8' });
  return { status: run.status, out: run.stdout + run.stderr };
}

test('a present dependency runs the test and registers nothing', () => {
  const { status, out } = runGated(true, '1');
  assert.equal(status, 0, out);
  assert.doesNotMatch(out, /# skipped [1-9]/);
});

test('a missing dependency skips when the gate is unset', () => {
  const { status, out } = runGated(false, undefined);
  assert.equal(status, 0, out);
  assert.match(out, /# skipped 1/);
});

test('a missing dependency fails by name when the gate is on', () => {
  const { status, out } = runGated(false, '1');
  assert.notEqual(status, 0, out);
  assert.match(out, /the widget is installed/);
});

test('only a gate of 1 turns it on', () => {
  assert.equal(runGated(false, '0').status, 0);
});
