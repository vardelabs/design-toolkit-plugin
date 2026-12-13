import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { RULES } from '../skills/design-audit/scripts/lib/lint-rules.mjs';

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), '..');
const SKILL = join(PLUGIN, 'skills', 'ui-motion');
const skill = readFileSync(join(SKILL, 'SKILL.md'), 'utf8');
const sharedMotion = readFileSync(join(PLUGIN, 'skills', 'site-taste', 'references', 'motion.md'), 'utf8');

test('ui-motion loads under its own name and routes marketing motion to site-taste', () => {
  const frontmatter = skill.split('\n---\n')[0];
  assert.match(frontmatter, /^name: ui-motion$/m);
  assert.match(frontmatter, /Do NOT use for marketing-page motion \(that is site-taste's references\/motion\.md\)/);
});

test('every design-audit rule id ui-motion names exists in the linter', () => {
  const ids = new Set(RULES.map((rule) => rule.id));
  const named = [...skill.matchAll(/design-audit's ((?:`[\w-]+`(?:, | and |, and )?)+) rules?/g)]
    .flatMap((match) => [...match[1].matchAll(/`([\w-]+)`/g)].map((id) => id[1]));
  assert.deepEqual(named.filter((id) => !ids.has(id)), []);
  assert.ok(named.includes('scale-zero') && named.includes('bounce-easing'), `parsed ids: ${named}`);
});

test('the motion.md sections ui-motion links to still exist', () => {
  for (const heading of ['## 2. Four questions before any animation', '## 3. Tokens', '## 6. Reduced motion and performance', '### Press and hover']) {
    assert.ok(sharedMotion.includes(`\n${heading}\n`), `motion.md lost "${heading}"`);
  }
  for (const token of ['--ease-out:', '--ease-in-out:']) assert.ok(sharedMotion.includes(token), `motion.md lost ${token}`);
});

test('ui-motion keeps the upstream MIT notice', () => {
  const license = readFileSync(join(SKILL, 'LICENSE'), 'utf8');
  assert.match(license, /^MIT License\n\nCopyright \(c\) 2026 Emil Kowalski\n/);
  assert.match(license, /The above copyright notice and this permission notice shall be included in all\ncopies or substantial portions of the Software\./);
  assert.match(readFileSync(join(SKILL, 'UPSTREAM'), 'utf8'), /^sha: [0-9a-f]{40}$/m);
});
