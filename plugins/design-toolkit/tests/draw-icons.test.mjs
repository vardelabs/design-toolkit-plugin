import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { missingDep } from './require-deps.mjs';

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), '..');
const SKILL = join(PLUGIN, 'skills', 'draw-icons');
const DEPS_MISSING = missingDep(
  'the sharp package in skills/draw-icons/scripts',
  existsSync(join(SKILL, 'scripts', 'node_modules', 'sharp')),
  'sheet.mjs npm packages not installed in skills/draw-icons/scripts',
);

// Hashes of the vendored files at the UPSTREAM pin. A local edit fails here, so a fix goes upstream or into UPSTREAM's "changed" line.
const PINNED = {
  'LICENSE': 'c95bae1d1ce0235ecccd3560b772ec1efb97f348a79f0fbe0a634f0c2ccefe2c',
  'references/styles.md': '9d4243973d08055f471d29aaa6e9f2abc0b75dca8851f983866dc50647bfdb74',
  'scripts/sheet.mjs': '47c710ee2c9364f304c6b0d4d88d93088eafed1b82be081b31ac47a50915586f',
  'scripts/package.json': 'c5cc78a93a8433078356861690d319bfd12b805c89a0289c5463a313bd89d689',
  'scripts/package-lock.json': '05131e8bf07ccce70fbe7037dc0a37c821ab6dfec92b77065fc1c395f84652b9',
  'SKILL.md body': '25e6f3a5c3dd5cb165e707f3172ca1105b25b4af890adb549f113a9472045902',
};

const sha256 = (data) => createHash('sha256').update(data).digest('hex');

function skillParts() {
  const text = readFileSync(join(SKILL, 'SKILL.md'), 'utf8');
  const end = text.indexOf('\n---\n', 4);
  return { frontmatter: text.slice(0, end), body: text.slice(end + 5) };
}

function filesUnder(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === 'node_modules') return [];
    return statSync(path).isDirectory() ? filesUnder(path) : [relative(SKILL, path)];
  });
}

test('draw-icons vendored files match the UPSTREAM pin', () => {
  const actual = Object.fromEntries(
    Object.keys(PINNED)
      .filter((path) => path !== 'SKILL.md body')
      .map((path) => [path, sha256(readFileSync(join(SKILL, path)))]),
  );
  actual['SKILL.md body'] = sha256(skillParts().body);
  assert.deepEqual(actual, PINNED);
});

test('draw-icons holds only the vendored files plus UPSTREAM', () => {
  const expected = ['LICENSE', 'SKILL.md', 'UPSTREAM', ...Object.keys(PINNED).filter((p) => p.includes('/'))].sort();
  assert.deepEqual(filesUnder(SKILL).sort(), expected);
});

test('draw-icons loads under its own name and routes away from ui-inspect and design-spec', () => {
  const { frontmatter } = skillParts();
  assert.match(frontmatter, /^name: draw-icons$/m);
  assert.match(frontmatter, /Do NOT use .*\(ui-inspect\).*\(design-spec\)/);
});

test('sheet.mjs renders a fixture icon to a PNG', { skip: DEPS_MISSING, timeout: 60_000 }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'draw-icons-sheet-'));
  const icon = join(dir, 'square.svg');
  writeFileSync(
    icon,
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="14" height="14" rx="2"/></svg>',
  );
  const out = join(dir, 'sheet.png');
  const run = spawnSync(process.execPath, [join(SKILL, 'scripts', 'sheet.mjs'), out, '20', '--dark', icon], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual([...readFileSync(out).subarray(1, 4)], [...Buffer.from('PNG')]);
});

test('sheet.mjs replaces a single-quoted fill and color on the root, never adding a second one', { skip: DEPS_MISSING, timeout: 60_000 }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'draw-icons-sheet-'));
  const icon = join(dir, 'quoted.svg');
  writeFileSync(
    icon,
    "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20' fill='none' color='red' stroke='currentColor'><rect x='3' y='3' width='14' height='14'/></svg>",
  );
  const out = join(dir, 'sheet.png');
  const run = spawnSync(process.execPath, [join(SKILL, 'scripts', 'sheet.mjs'), out, '20', '--fill', icon], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual([...readFileSync(out).subarray(1, 4)], [...Buffer.from('PNG')]);
});
