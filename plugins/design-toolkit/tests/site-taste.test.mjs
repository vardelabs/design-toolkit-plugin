import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { findChrome } from '../skills/design-spec/scripts/lib/cdp.mjs';
import { hostRestrictsUserNamespaces, launchBrowser, useBundledChromiumIfNeeded } from '../skills/design-spec/scripts/lib/launch-browser.mjs';
import { findPlaywrightChromium } from '../skills/design-spec/scripts/lib/playwright-chromium.mjs';
import { missingDep } from './require-deps.mjs';

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), '..');
const SKILL = join(PLUGIN, 'skills', 'site-taste');
const LANDING = join(PLUGIN, 'tests', 'fixtures', 'site-taste-landing', 'index.html');
const BROWSER = findChrome() || findPlaywrightChromium();
const NO_CHROME = missingDep('Chrome, Edge, or Chromium', BROWSER);

// The vendored inspector launches Chrome with upstream's flags only, so on a host that blocks the sandbox the test hands it a wrapper.
function browserForInspector() {
  if (!hostRestrictsUserNamespaces()) return BROWSER;
  const wrapper = join(mkdtempSync(join(tmpdir(), 'site-taste-chrome-')), 'chrome');
  writeFileSync(wrapper, `#!/bin/sh\nexec '${BROWSER.replaceAll("'", "'\\''")}' --no-sandbox "$@"\n`);
  chmodSync(wrapper, 0o755);
  return wrapper;
}

test('site-taste shares design-spec\'s cdp.mjs byte for byte', () => {
  const shared = readFileSync(join(PLUGIN, 'skills', 'design-spec', 'scripts', 'lib', 'cdp.mjs'));
  const vendored = readFileSync(join(SKILL, 'scripts', 'lib', 'cdp.mjs'));
  assert.ok(shared.equals(vendored), 'the two cdp.mjs copies differ; re-sync both to the same upstream pin');
});

function withoutNoPreferenceBlocks(css) {
  const opener = '@media (prefers-reduced-motion: no-preference) {';
  let rest = css;
  for (let start = rest.indexOf(opener); start !== -1; start = rest.indexOf(opener)) {
    let depth = 0;
    let end = start + opener.length - 1;
    do {
      if (rest[end] === '{') depth += 1;
      if (rest[end] === '}') depth -= 1;
      end += 1;
    } while (depth > 0 && end < rest.length);
    rest = rest.slice(0, start) + rest.slice(end);
  }
  return rest;
}

test('site-taste scales a pressed button only when reduced motion is off', () => {
  for (const file of [join(SKILL, 'assets', 'base.css'), join(SKILL, 'references', 'motion.md')]) {
    const text = readFileSync(file, 'utf8');
    assert.match(text, /:active\s*\{[^}]*transform/, `${file} lost its press scale`);
    assert.doesNotMatch(withoutNoPreferenceBlocks(text), /:active\s*\{[^}]*transform/, `${file} scales on press under reduced motion`);
  }
});

test('the synthetic landing page passes the site-taste linter', () => {
  const run = spawnSync(process.execPath, [join(SKILL, 'scripts', 'lint.mjs'), LANDING], { encoding: 'utf8' });
  assert.match(run.stdout, /RESULT: 0 FAIL/, run.stdout + run.stderr);
});

test('the synthetic landing page passes the site-taste inspector with 0 FAIL', { skip: NO_CHROME, timeout: 240_000 }, () => {
  const out = mkdtempSync(join(tmpdir(), 'site-taste-inspect-'));
  const run = spawnSync(process.execPath, [join(SKILL, 'scripts', 'inspect.mjs'), LANDING, '--out', out, '--json'], {
    encoding: 'utf8',
    env: { ...process.env, CHROME_PATH: browserForInspector() },
  });
  const report = JSON.parse(readFileSync(join(out, 'report.json'), 'utf8'));
  const fails = report.findings.filter((finding) => finding.level === 'FAIL');
  assert.deepEqual(fails.map((finding) => `${finding.id} @${finding.width}px`), [], run.stderr);
  assert.equal(run.status, 0, run.stderr);
});

const VIEWPORT = { width: 800, height: 600 };
// base.js's load-time safety net reveals whatever is in view 2.5 s after load, so the scroll comes after it.
const PAST_SAFETY_NET_MS = 3200;

function revealPage(targetHeight) {
  const dir = mkdtempSync(join(tmpdir(), 'site-taste-reveal-'));
  const file = join(dir, 'index.html');
  writeFileSync(file, `<!doctype html><html><head><script>document.documentElement.classList.add('js')</script>
<style>body{margin:0}.js [data-reveal]{opacity:0}.js [data-reveal].is-in{opacity:1}</style></head><body>
<div style="height:2000px"></div><div id="target" data-reveal style="height:${targetHeight}px"></div><div style="height:2000px"></div>
<script src="${pathToFileURL(join(SKILL, 'assets', 'base.js')).href}"></script></body></html>`);
  return pathToFileURL(file).href;
}

// Scrolls the target's top edge to `topInViewport` px from the viewport top, then reports whether it is revealed.
async function revealedAfterScroll(page, topInViewport) {
  await page.eval((top) => { scrollTo(0, document.getElementById('target').offsetTop - top); }, topInViewport);
  await new Promise((resolve) => setTimeout(resolve, 400));
  return page.eval(() => document.getElementById('target').classList.contains('is-in'));
}

async function withRevealPage(targetHeight, use) {
  useBundledChromiumIfNeeded();
  const browser = await launchBrowser({ warn: () => {} });
  try {
    const page = await browser.newPage(VIEWPORT);
    await page.goto(revealPage(targetHeight), { timeoutMs: 5000, settleMs: PAST_SAFETY_NET_MS });
    await use(page);
  } finally {
    await browser.close();
  }
}

test('a reveal target fifteen viewports tall is revealed once it scrolls into view', { skip: NO_CHROME, timeout: 60_000 }, async () => {
  await withRevealPage(15 * VIEWPORT.height, async (page) => {
    assert.equal(await revealedAfterScroll(page, 300), true);
  });
});

test('a short reveal target waits until a tenth of it is inside the reveal area', { skip: NO_CHROME, timeout: 60_000 }, async () => {
  // The reveal area ends 12% above the viewport bottom, at 528 px of 600; 20 px of a 400 px target is 5%.
  await withRevealPage(400, async (page) => {
    assert.equal(await revealedAfterScroll(page, 508), false, 'revealed at 5% visible');
    assert.equal(await revealedAfterScroll(page, 300), true, 'not revealed at 57% visible');
  });
});
