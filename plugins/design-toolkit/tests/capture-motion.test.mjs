import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';
import { findChrome } from '../skills/design-spec/scripts/lib/cdp.mjs';
import { launchBrowser, useBundledChromiumIfNeeded } from '../skills/design-spec/scripts/lib/launch-browser.mjs';
import { findPlaywrightChromium } from '../skills/design-spec/scripts/lib/playwright-chromium.mjs';
import { missingDep } from './require-deps.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SKILL = join(HERE, '..', 'skills', 'design-spec');
const MOTION = join(SKILL, 'scripts', 'capture-motion.mjs');
const FIXTURE = join(HERE, 'fixtures', 'motion', 'index.html');
const HAS_FFMPEG = !spawnSync(process.env.FFMPEG_PATH || 'ffmpeg', ['-version'], { stdio: 'ignore' }).error;
const NO_BROWSER = missingDep('Chrome or Playwright Chromium', findChrome() || findPlaywrightChromium());
const NO_FFMPEG = missingDep('ffmpeg', HAS_FFMPEG);
const SKIP = NO_BROWSER || NO_FFMPEG;

function workdir() {
  return mkdtempSync(join(tmpdir(), 'design-spec-motion-'));
}

function page(dir, html) {
  const file = join(dir, 'page.html');
  writeFileSync(file, `<!doctype html><html><head><style>body{margin:0}</style></head><body>${html}</body></html>`);
  return file;
}

function record(args) {
  return JSON.parse(execFileSync(process.execPath, [MOTION, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
}

// GIF logical screen size: little-endian width and height at byte offsets 6 and 8.
function gifSize(file) {
  const buf = readFileSync(file);
  return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
}

// The red channel of a PNG's top-left pixel. Every PNG filter leaves the first pixel of the first row as
// stored, since it has no left or upper neighbour.
function firstRed(file) {
  const png = readFileSync(file);
  const chunks = [];
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at)) {
    if (png.toString('latin1', at + 4, at + 8) === 'IDAT') chunks.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  }
  return inflateSync(Buffer.concat(chunks))[1];
}

function frame(dir, name, theme, index) {
  return join(dir, `${name}-frames`, theme, `${String(index).padStart(5, '0')}.png`);
}

const STEPS = ['--duration', '1000', '--fps', '10', '--strip', '2', '--theme', 'light', '--viewport', '200x100', '--keep-frames'];

test('a frame(ms) hook draws each frame at its exact time', { skip: SKIP }, () => {
  const dir = workdir();
  const url = page(dir, '<script>window.frame = (ms) => { document.body.style.background = `rgb(${Math.round(ms / 4)},0,0)`; };</script>');
  const out = record(['--url', url, '--out', dir, '--name', 'hook', ...STEPS]);
  assert.equal(out.stepping, 'frame hook');
  assert.equal(out.frames, 10);
  assert.deepEqual([0, 4, 9].map((i) => firstRed(frame(dir, 'hook', 'light', i))), [0, 100, 225]);
});

test('a CSS animation is paused and seeked to each frame time, from its start', { skip: SKIP }, () => {
  const dir = workdir();
  const url = page(dir, '<style>#glow{width:20px;height:20px;animation:glow 1s linear infinite}@keyframes glow{from{background:rgb(0,0,0)}to{background:rgb(200,0,0)}}</style><div id="glow"></div>');
  const out = record(['--url', url, '--out', dir, '--name', 'css', ...STEPS]);
  assert.equal(out.stepping, 'web animations');
  const reds = [0, 5].map((i) => firstRed(frame(dir, 'css', 'light', i)));
  assert.ok(Math.abs(reds[0]) <= 2 && Math.abs(reds[1] - 100) <= 2, `reds ${reds}`);
});

test('--click starts a transition with the clock, and the crop fits its end state', { skip: SKIP }, () => {
  const dir = workdir();
  const url = page(dir, '<style>#p{width:40px;height:10px;background:rgb(0,0,0);transition:height 1s linear,background-color 1s linear}#p.on{height:60px;background:rgb(200,0,0)}</style>'
    + '<div id="p"></div><button id="go" onclick="p.classList.add(\'on\')" style="position:absolute;left:100px;top:0">Go</button>');
  const out = record(['--url', url, '--out', dir, '--name', 'tr', '--click', '#go', '--selector', '#p', '--margin', '0', ...STEPS]);
  const reds = [0, 5].map((i) => firstRed(frame(dir, 'tr', 'light', i)));
  assert.ok(reds[0] <= 2 && Math.abs(reds[1] - 100) <= 2, `reds ${reds}`);
  assert.equal(out.clip.height, Math.round(10 + (50 * 9) / 10));
});

test('a load-time animation shorter than the settle wait is held at its start', { skip: SKIP }, () => {
  const dir = workdir();
  const url = page(dir, '<style>#a{width:20px;height:20px;background:rgb(200,0,0);animation:fade 200ms linear}@keyframes fade{from{background:rgb(0,0,0)}}</style><div id="a"></div>');
  record(['--url', url, '--out', dir, '--name', 'load', ...STEPS, '--fps', '25', '--duration', '400', '--strip', '2']);
  const reds = [0, 2].map((i) => firstRed(frame(dir, 'load', 'light', i)));
  assert.ok(reds[0] <= 2 && Math.abs(reds[1] - 80) <= 3, `reds ${reds}`);
});

test('an animation that starts after the load, before the clock, is held at its start', { skip: SKIP }, () => {
  const dir = workdir();
  const url = page(dir, '<style>#a{width:20px;height:20px;background:rgb(200,0,0)}#a.in{animation:fade 200ms linear}@keyframes fade{from{background:rgb(0,0,0)}}</style>'
    + '<div id="a"></div><script>addEventListener("load", () => setTimeout(() => document.getElementById("a").className = "in", 50));</script>');
  record(['--url', url, '--out', dir, '--name', 'late', ...STEPS, '--fps', '25', '--duration', '400', '--strip', '2', '--settle', '600']);
  const reds = [0, 2].map((i) => firstRed(frame(dir, 'late', 'light', i)));
  assert.ok(reds[0] <= 2 && Math.abs(reds[1] - 80) <= 3, `reds ${reds}`);
});

test('a theme toggle\'s own transition ends before the clip and never replays in it', { skip: SKIP }, () => {
  const dir = workdir();
  const url = page(dir, '<style>body{background:rgb(255,255,255);transition:background 3s linear}#p{position:absolute;left:150px;width:20px;height:20px;background:#08c;animation:pulse 1s linear infinite}@keyframes pulse{to{opacity:.3}}</style>'
    + '<div id="p"></div><button id="toggle" style="position:absolute;top:60px;left:150px" onclick="document.body.style.background = \'rgb(17,17,17)\'">Theme</button>');
  record(['--url', url, '--out', dir, '--name', 'toggled', ...STEPS.filter((a) => a !== 'light' && a !== '--theme'), '--theme', 'dark', '--theme-toggle', '#toggle', '--duration', '400', '--settle', '50']);
  assert.deepEqual([0, 3].map((i) => firstRed(frame(dir, 'toggled', 'dark', i))), [17, 17], 'a transition longer than the settle still ends before the clip');
});

test('a click handler that updates on a later task still starts its transition at the first frame', { skip: SKIP }, () => {
  const dir = workdir();
  const url = page(dir, '<style>#p{width:20px;height:20px;background:rgb(0,0,0);transition:background-color 1s linear}#p.on{background:rgb(200,0,0)}</style>'
    + '<div id="p"></div><button id="go" onclick="setTimeout(() => p.classList.add(\'on\'))" style="position:absolute;left:100px;top:0">Go</button>');
  record(['--url', url, '--out', dir, '--name', 'late', '--click', '#go', ...STEPS]);
  const reds = [0, 5].map((i) => firstRed(frame(dir, 'late', 'light', i)));
  assert.ok(reds[0] <= 2 && Math.abs(reds[1] - 100) <= 2, `reds ${reds}`);
});

test('the crop holds an element that slides across the clip', { skip: SKIP }, () => {
  const dir = workdir();
  const url = page(dir, '<style>#s{position:absolute;left:0;top:0;width:20px;height:20px;background:#00a;animation:slide 1s linear forwards}@keyframes slide{to{transform:translateX(150px)}}</style><div id="s"></div>');
  const out = record(['--url', url, '--out', dir, '--name', 'slide', '--selector', '#s', '--margin', '0', ...STEPS, '--viewport', '300x100']);
  assert.equal(out.clip.x, 0);
  assert.equal(out.clip.width, 20 + 135);
});

// The server runs in this process, so the capture runs as a child the event loop can wait on.
test('a short animation is held while a slow image holds back the load event', { skip: SKIP }, async () => {
  const dir = workdir();
  const html = '<!doctype html><style>body{margin:0}#a{width:20px;height:20px;background:rgb(200,0,0);animation:fade 200ms linear}@keyframes fade{from{background:rgb(0,0,0)}}</style>'
    + '<div id="a"></div><img src="/slow.png" alt="">';
  const server = createServer((req, res) => {
    if (req.url === '/slow.png') setTimeout(() => res.end(), 800);
    else res.end(html);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  try {
    const url = `http://127.0.0.1:${server.address().port}/`;
    await promisify(execFile)(process.execPath, [MOTION, '--url', url, '--out', dir, '--name', 'slow', ...STEPS, '--fps', '25', '--duration', '400', '--strip', '2']);
  } finally {
    server.close();
  }
  const reds = [0, 2].map((i) => firstRed(frame(dir, 'slow', 'light', i)));
  assert.ok(reds[0] <= 2 && Math.abs(reds[1] - 80) <= 3, `reds ${reds}`);
});

test('every theme is recorded with one crop that holds each theme\'s box', { skip: SKIP }, () => {
  const dir = workdir();
  const url = page(dir, '<style>#b{width:40px;height:20px;background:#08c;animation:pulse 1s linear infinite}@keyframes pulse{to{opacity:.5}}'
    + '@media (prefers-color-scheme: dark){body{background:#000}#b{width:90px}}</style><div id="b"></div>');
  const out = record(['--url', url, '--out', dir, '--name', 'wide', '--selector', '#b', '--margin', '0', '--duration', '400', '--fps', '10', '--strip', '2', '--viewport', '200x100']);
  assert.deepEqual(out.themes, ['light', 'dark']);
  assert.equal(out.clip.width, 90);
});

test('a close-up shoots one element at its own scale beside the clip, light and dark side by side', { skip: SKIP }, () => {
  const dir = workdir();
  const out = record(['--url', FIXTURE, '--out', dir, '--name', 'loader', '--viewport', '480x320', '--selector', '.panel', '--duration', '400', '--close-up', '.loader', '--close-up-scale', '4', '--close-up-margin', '0']);
  assert.deepEqual(out.themes, ['light', 'dark']);
  assert.deepEqual(gifSize(out.gif), { width: out.clip.width * 2 * 2, height: out.clip.height * 2 });
  assert.equal(out.closeUp.scale, 4);
  assert.deepEqual(gifSize(out.closeUp.gif), { width: out.closeUp.clip.width * 4 * 2, height: out.closeUp.clip.height * 4 });
  assert.ok(out.closeUp.clip.width < out.clip.width, 'the close-up crops to the one element');
  for (const file of [out.mp4, out.closeUp.mp4, out.strips.light, out.strips.dark, out.closeUp.strips.dark]) assert.ok(existsSync(file), file);
  assert.equal(existsSync(join(dir, 'loader-frames')), false, 'frames are removed without --keep-frames');
});

test('a close-up shoots the colour modes the page ships at its own scale', { skip: SKIP }, () => {
  const dir = workdir();
  const url = page(dir, `<style>body{background:#fff}#dot{width:20px;height:20px;background:#a00;animation:slide 1s linear infinite}@keyframes slide{to{transform:translateX(40px)}}
    @media (prefers-color-scheme: dark) and (min-resolution: 3dppx){body{background:#111}}</style><div id="dot"></div>`);
  const out = record(['--url', url, '--out', dir, '--name', 'dense', '--viewport', '200x100', '--duration', '200', '--close-up', '#dot', '--close-up-scale', '4']);
  assert.deepEqual([out.themes, out.closeUp.themes], [['light'], ['light', 'dark']]);
  assert.deepEqual([out.colorModes.modes, out.closeUp.colorModes.modes], [['light'], ['light', 'dark']]);
  assert.ok(existsSync(out.closeUp.strips.dark));
});

test('a clip whose frames are all the same fails, unless it records reduced motion', { skip: SKIP }, () => {
  const dir = workdir();
  const args = ['--url', FIXTURE, '--out', dir, '--name', 'still', '--viewport', '480x320', '--selector', '.panel', '--duration', '400', '--theme', 'light'];
  const run = spawnSync(process.execPath, [MOTION, ...args, '--reduced-motion'], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(JSON.parse(run.stdout).moving, false);
  const still = page(dir, '<p>Nothing here moves.</p>');
  const failed = spawnSync(process.execPath, [MOTION, '--url', still, '--out', dir, '--duration', '400', '--theme', 'light'], { encoding: 'utf8' });
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /nothing moved/);
  assert.equal(existsSync(join(dir, 'motion-frames')), false, 'a failed run leaves no frames behind');
  const sameEveryFrame = page(dir, '<script>window.frame = () => { document.body.style.background = "#fff"; };</script>');
  const hooked = spawnSync(process.execPath, [MOTION, '--url', sameEveryFrame, '--out', dir, '--duration', '400', '--theme', 'light'], { encoding: 'utf8' });
  assert.equal(hooked.status, 1, 'a hook that draws the same frame each time is still');
});

test('the colour modes are read once an intro animation has run, not from its first frame', { skip: SKIP }, () => {
  const dir = workdir();
  const url = page(dir, '<style>body{background:#fff;animation:intro 100ms linear}@keyframes intro{from{background:#000}}'
    + '#b{width:40px;height:20px;background:#08c;animation:pulse 1s linear infinite}@keyframes pulse{to{opacity:.5}}'
    + '@media (prefers-color-scheme: dark){body{background:#222;animation:none}}</style><div id="b"></div>');
  const out = record(['--url', url, '--out', dir, '--name', 'intro', '--selector', '#b', '--duration', '400', '--fps', '10', '--strip', '2', '--viewport', '200x100']);
  assert.deepEqual(out.themes, ['light', 'dark']);
});

test('--wait-for reaches a selector that the page\'s own animation mounts when it ends', { skip: SKIP }, () => {
  const dir = workdir();
  const url = page(dir, '<style>#a{width:20px;height:20px;background:#08c}#a.in{animation:grow 150ms linear}@keyframes grow{from{width:0}}'
    + '#t{width:20px;height:20px;background:#c80;animation:pulse 1s linear infinite}@keyframes pulse{to{opacity:.3}}</style><div id="a"></div>'
    + '<script>addEventListener("load", () => setTimeout(() => { const a = document.getElementById("a"); a.className = "in";'
    + ' a.onanimationend = () => document.body.insertAdjacentHTML("beforeend", "<div id=\\"t\\"></div>"); }, 50));</script>');
  const out = record(['--url', url, '--out', dir, '--name', 'mounted', '--wait-for', '#t', '--selector', '#t', '--duration', '400', '--fps', '10', '--strip', '2', '--theme', 'light', '--viewport', '200x100']);
  assert.equal(out.moving, true);
});

test('an entrance that starts with a theme toggle plays from its start, and a stopped transition never fails the run', { skip: SKIP }, () => {
  const dir = workdir();
  const url = page(dir, '<style>body{background:rgb(255,255,255);transition:background 3s linear}#a{width:20px;height:20px;background:rgb(200,0,0)}#a.in{animation:fade 200ms linear}@keyframes fade{from{background:rgb(0,0,0)}}</style>'
    + '<div id="a"></div><button id="toggle" style="position:absolute;top:60px;left:150px" onclick="document.body.style.background = \'rgb(17,17,17)\'; document.getElementById(\'a\').className = \'in\';'
    + ' document.body.style.outline = \'1px solid red\'; document.body.style.transition = \'background 3s linear, outline-color 3s linear\'; requestAnimationFrame(() => { for (const t of document.getAnimations()) if (t.transitionProperty === \'outline-color\') t.playbackRate = 0; });">Theme</button>');
  record(['--url', url, '--out', dir, '--name', 'entrance', ...STEPS.filter((a) => a !== 'light' && a !== '--theme'), '--theme', 'dark', '--theme-toggle', '#toggle', '--fps', '25', '--duration', '400', '--strip', '2', '--settle', '50']);
  const reds = [0, 2].map((i) => firstRed(frame(dir, 'entrance', 'dark', i)));
  assert.ok(reds[0] <= 2 && Math.abs(reds[1] - 80) <= 3, `reds ${reds}`);
});

test('a theme that is still on purpose records beside a theme that moves', { skip: SKIP }, () => {
  const dir = workdir();
  const url = page(dir, '<style>#b{width:40px;height:20px;background:#08c;animation:pulse 1s linear infinite}@keyframes pulse{to{opacity:.5}}'
    + '@media (prefers-color-scheme: dark){body{background:#000}#b{animation:none}}</style><div id="b"></div>');
  const out = record(['--url', url, '--out', dir, '--name', 'half', '--duration', '400', '--fps', '10', '--strip', '2', '--viewport', '200x100']);
  assert.deepEqual(out.themes, ['light', 'dark']);
  assert.equal(out.moving, true);
  assert.deepEqual(out.stillThemes, ['dark']);
  assert.ok(existsSync(out.gif));
});

test('each theme lists its broken images once', { skip: SKIP }, () => {
  const dir = workdir();
  const url = page(dir, '<style>#b{width:40px;height:20px;background:#08c;animation:pulse 1s linear infinite}@keyframes pulse{to{opacity:.5}}'
    + '@media (prefers-color-scheme: dark){body{background:#000}}</style><div id="b"></div><img src="missing.png" alt="">');
  const out = record(['--url', url, '--out', dir, '--name', 'broken', '--selector', '#b', '--duration', '400', '--fps', '10', '--strip', '2', '--viewport', '200x100']);
  assert.deepEqual(out.themes, ['light', 'dark']);
  assert.deepEqual(out.brokenImages, ['missing.png', 'missing.png']);
});

test('a missing ffmpeg fails before any browser starts, and says how to install it', () => {
  const run = spawnSync(process.execPath, [MOTION, '--url', FIXTURE, '--out', workdir()], { encoding: 'utf8', env: { ...process.env, FFMPEG_PATH: join(tmpdir(), 'no-such-ffmpeg') } });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /ffmpeg is not installed/);
});

async function rendered(template, blockId, data, probe) {
  const dir = workdir();
  const html = readFileSync(join(SKILL, 'assets', template), 'utf8');
  const pattern = new RegExp(`(<script type="application/json" id="${blockId}">)[\\s\\S]*?(</script>)`);
  writeFileSync(join(dir, template), html.replace(pattern, `$1${JSON.stringify(data)}$2`));
  useBundledChromiumIfNeeded();
  const browser = await launchBrowser({ warn: () => {} });
  try {
    const tab = await browser.newPage();
    await tab.goto(pathToFileURL(join(dir, template)).href, { timeoutMs: 5000, settleMs: 0 });
    return await tab.eval(probe);
  } finally {
    await browser.close();
  }
}

const MOTION_ENTRY = {
  label: 'Loading dots',
  lookFor: 'One full turn.',
  clip: 'shots/loader.gif',
  strips: { light: 'shots/loader-strip-light.png', dark: 'shots/loader-strip-dark.png' },
  closeUp: { clip: 'shots/loader-close.gif', strips: { light: 'shots/loader-close-strip-light.png', dark: 'shots/loader-close-strip-dark.png' } },
};
const BASE = { ref: 'example-org/example-app#9', status: 'Draft', title: 'Synthetic motion', summary: 'One line.', viewport: '480x320', source: 'synthetic', captured: 'now' };

test('the card shows a motion clip as key-frame strips and names the GIFs sent with it', { skip: NO_BROWSER }, async () => {
  const block = await rendered('card.html', 'card-data', { ...BASE, motion: [MOTION_ENTRY] }, () => {
    const motion = document.querySelector('.motion');
    return {
      labels: [...motion.querySelectorAll('.theme')].map((n) => n.textContent),
      images: [...motion.querySelectorAll('img')].map((i) => i.getAttribute('src')),
      plays: motion.querySelector('.plays').textContent,
    };
  });
  assert.deepEqual(block.labels, ['Light', 'Dark', 'Close-up, light', 'Close-up, dark']);
  assert.deepEqual(block.images, [MOTION_ENTRY.strips.light, MOTION_ENTRY.strips.dark, MOTION_ENTRY.closeUp.strips.light, MOTION_ENTRY.closeUp.strips.dark]);
  assert.match(block.plays, /loader\.gif and loader-close\.gif, sent with this card/);
});

test('the sheet plays each motion clip and its close-up inline, naming the order of the modes', { skip: NO_BROWSER }, async () => {
  const data = { ...BASE, round: 1, changes: [], questions: [], colorModes: { modes: ['light', 'dark'], note: 'both' }, motion: [MOTION_ENTRY] };
  const section = await rendered('sheet.html', 'sheet-data', data, () => {
    const motion = document.querySelector('.motion');
    return { heads: [...motion.querySelectorAll('.colhead, .subhead')].map((n) => n.textContent), images: [...motion.querySelectorAll('img')].map((i) => i.getAttribute('src')) };
  });
  assert.deepEqual(section.heads, ['Light on the left, dark on the right', 'Close-Up']);
  assert.deepEqual(section.images, [MOTION_ENTRY.clip, MOTION_ENTRY.closeUp.clip]);
});

test('a close-up with modes of its own is labelled from them, on the sheet and on the card', { skip: NO_BROWSER }, async () => {
  const { strips, closeUp, ...entry } = MOTION_ENTRY;
  const page = { ...BASE, round: 1, changes: [], questions: [], colorModes: { modes: ['light'], note: 'light only' } };
  const clip = { ...entry, themes: ['light'], strips: { light: strips.light }, closeUp: { ...closeUp, themes: ['light', 'dark'] } };
  const heads = await rendered('sheet.html', 'sheet-data', { ...page, motion: [clip] }, () =>
    [...document.querySelectorAll('.motion .colhead, .motion .subhead')].map((n) => n.textContent));
  assert.deepEqual(heads, ['Light', 'Close-Up: Light on the left, dark on the right']);
  const labels = await rendered('card.html', 'card-data', { ...page, motion: [clip] }, () =>
    [...document.querySelectorAll('.motion .theme')].map((n) => n.textContent));
  assert.deepEqual(labels, ['Light', 'Close-up, light', 'Close-up, dark']);
});
