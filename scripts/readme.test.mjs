import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

test('the root README names every skill the plugin ships', () => {
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
  const skills = readdirSync(join(ROOT, 'plugins', 'design-toolkit', 'skills'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  assert.ok(skills.length > 0, 'found no skill folders');
  assert.deepEqual(skills.filter((name) => !readme.includes(`**${name}**`)), []);
});
