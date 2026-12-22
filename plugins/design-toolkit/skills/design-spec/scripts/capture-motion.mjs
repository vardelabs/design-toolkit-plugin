#!/usr/bin/env node
// Motion capture: steps a page through time in headless Chrome, shoots every frame in each colour mode the
// app ships, and has ffmpeg build a GIF, an MP4 and a key-frame strip with the modes side by side.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { detectColorModes, planColorModes } from './lib/color-modes.mjs';
import { launchBrowser, useBundledChromiumIfNeeded } from './lib/launch-browser.mjs';
import { clipFor, openPage, parseTheme, parseViewport, preparePage, toUrl } from './lib/page.mjs';

const USAGE = `usage: node capture-motion.mjs --url <url|file> [--out dir] [--name base]
  [--viewport desktop|narrow|WIDTHxHEIGHT] [--theme light|dark]... [--selector css]... [--margin px]
  [--click css]... [--duration ms] [--fps n] [--scale n] [--strip n]
  [--close-up css] [--close-up-scale n] [--close-up-margin px] [--reduced-motion]
  [--theme-toggle css]... [--cookies file.json] [--wait-for css] [--settle ms] [--keep-frames]`;

// A GIF stores each frame's delay in hundredths of a second, so 25 fps (4/100 s) is the nearest common rate
// it plays at true speed; 30 fps rounds to 3/100 s and runs fast.
const DEFAULT_FPS = '25';
const STRIP_PADDING = 12;
const STRIP_COLOUR = '0xc9ccd2';

function bounded(value, name, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(`--${name} must be a number from ${min} to ${max}`);
  return n;
}

function readOptions(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      url: { type: 'string' },
      out: { type: 'string', default: '.' },
      name: { type: 'string', default: 'motion' },
      viewport: { type: 'string', default: 'desktop' },
      theme: { type: 'string', multiple: true },
      selector: { type: 'string', multiple: true, default: [] },
      margin: { type: 'string', default: '24' },
      click: { type: 'string', multiple: true, default: [] },
      duration: { type: 'string', default: '2000' },
      fps: { type: 'string', default: DEFAULT_FPS },
      scale: { type: 'string', default: '2' },
      strip: { type: 'string', default: '5' },
      'close-up': { type: 'string' },
      'close-up-scale': { type: 'string', default: '8' },
      'close-up-margin': { type: 'string', default: '8' },
      'reduced-motion': { type: 'boolean', default: false },
      'theme-toggle': { type: 'string', multiple: true, default: [] },
      cookies: { type: 'string' },
      'wait-for': { type: 'string' },
      settle: { type: 'string', default: '300' },
      'keep-frames': { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
  });
  if (values.help || !values.url) return null;
  const fps = bounded(values.fps, 'fps', 1, 60);
  const durationMs = bounded(values.duration, 'duration', 100, 20000);
  const strip = bounded(values.strip, 'strip', 2, 12);
  const frames = Math.round((durationMs * fps) / 1000);
  if (frames < strip) throw new Error(`--duration ${durationMs} at --fps ${fps} makes ${frames} frames, fewer than --strip ${strip}`);
  return {
    url: toUrl(values.url),
    out: resolve(values.out),
    name: values.name,
    viewport: parseViewport(values.viewport),
    themes: values.theme?.map(parseTheme) ?? null,
    selectors: values.selector,
    margin: Number(values.margin),
    clicks: values.click,
    fps,
    durationMs,
    frames,
    strip,
    scale: bounded(values.scale, 'scale', 1, 4),
    closeUp: values['close-up'] ? {
      selector: values['close-up'],
      scale: bounded(values['close-up-scale'], 'close-up-scale', 2, 16),
      margin: Number(values['close-up-margin']),
    } : null,
    reducedMotion: values['reduced-motion'],
    themeToggles: values['theme-toggle'],
    cookies: values.cookies ? JSON.parse(readFileSync(values.cookies, 'utf8')) : null,
    waitFor: values['wait-for'],
    settleMs: Number(values.settle),
    keepFrames: values['keep-frames'],
    motion: true,
    initScript: `(${installClock})();`,
    releaseHold: (page) => page.eval(() => window.__designSpecRelease()),
    resumeHold: (page) => page.eval(() => window.__designSpecResume()),
  };
}

function ffmpegPath() {
  return process.env.FFMPEG_PATH || 'ffmpeg';
}

function requireFfmpeg() {
  const probe = spawnSync(ffmpegPath(), ['-version'], { stdio: 'ignore' });
  if (probe.error || probe.status !== 0) {
    throw new Error('ffmpeg is not installed, so no GIF or MP4 can be built. Install it (brew install ffmpeg, apt install ffmpeg), or set FFMPEG_PATH.');
  }
}

function ffmpeg(args) {
  const run = spawnSync(ffmpegPath(), ['-hide_banner', '-loglevel', 'error', '-y', ...args], { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(`ffmpeg failed: ${(run.stderr || '').trim().slice(-600)}`);
}

// Runs in the page. One clock drives every moving part: the page's own frame(ms) hook when it has one, and
// every Web Animation (CSS animations, CSS transitions, the Web Animations API), each paused and seeked. An
// animation found later starts its own time when it is found, so a delayed one still plays from its start.
// Until the clock starts, each frame pauses every new animation at its start, except while the hold is
// released, so a short one cannot finish and leave document.getAnimations() before it is recorded.
function installClock() {
  if (window.__designSpecStep) return;
  const started = new Map();
  const ignored = new WeakSet();
  let state = 'hold';
  const track = (ms) => {
    for (const animation of document.getAnimations()) {
      if (started.has(animation) || ignored.has(animation)) continue;
      animation.pause();
      started.set(animation, ms);
    }
  };
  const hold = () => {
    if (state === 'clock') return;
    if (state === 'hold') track(0);
    requestAnimationFrame(hold);
  };
  requestAnimationFrame(hold);
  // While the hold is released, the page runs its own animations: --wait-for needs that to reach its
  // selector, and a theme toggle to run its transition. On resume, each CSS transition is finished and left
  // out of the clip, since a theme change starts those, so the clip never replays it. Any other animation
  // still running, an entrance or a loop, is held from its start and plays in the clip.
  window.__designSpecRelease = () => { state = 'free'; };
  window.__designSpecResume = () => {
    for (const animation of document.getAnimations()) {
      if (started.has(animation) || !(animation instanceof CSSTransition) || animation.playbackRate === 0) continue;
      animation.finish();
      ignored.add(animation);
    }
    state = 'hold';
  };
  window.__designSpecStep = (ms) => {
    state = 'clock';
    if (typeof window.frame === 'function') window.frame(ms);
    track(ms);
    for (const [animation, from] of started) animation.currentTime = ms - from;
    return { hook: typeof window.frame === 'function', animations: started.size };
  };
}

// Two frames pass after the clicks, so a handler that updates on a later task or frame has started its
// transition. The clock then pauses it and sets it back to its start: the frames it ran in real time never show.
async function startClock(page, clicks) {
  const missing = await page.eval((list) => {
    for (const selector of list) {
      const el = document.querySelector(selector);
      if (!el) return selector;
      el.click();
    }
    return null;
  }, clicks);
  if (missing) throw new Error(`--click "${missing}" matched nothing`);
  await paintFrame(page);
  await page.eval(() => window.__designSpecStep(0));
}

function paintFrame(page) {
  return page.eval(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
}

// Whole CSS pixels, so every theme and every frame shares one crop and ffmpeg can stack them.
async function cropFor(page, selectors, margin, viewport) {
  const box = selectors.length ? await clipFor(page, selectors, margin) : { x: 0, y: 0, width: viewport.width, height: viewport.height };
  const x = Math.floor(box.x);
  const y = Math.floor(box.y);
  return { x, y, width: Math.ceil(box.x + box.width) - x, height: Math.ceil(box.y + box.height) - y, scale: 1 };
}

function unionOf(boxes) {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.width));
  const bottom = Math.max(...boxes.map((b) => b.y + b.height));
  return { x, y, width: right - x, height: bottom - y, scale: 1 };
}

// The crop holds the element's box at every frame time, so a panel that opens and an element that slides
// in both stay inside it.
async function cropAcrossClip(page, opts, pass) {
  const boxes = [];
  for (let i = 0; i < opts.frames; i++) {
    await page.eval((ms) => window.__designSpecStep(ms), (i * 1000) / opts.fps);
    boxes.push(await cropFor(page, pass.selectors, pass.margin, opts.viewport));
  }
  await page.eval(() => window.__designSpecStep(0));
  return unionOf(boxes);
}

function frameFile(dir, index) {
  return join(dir, `${String(index).padStart(5, '0')}.png`);
}

async function themedPage(browser, opts, pass, look) {
  const page = await openPage(browser, { width: opts.viewport.width, height: opts.viewport.height });
  try {
    await preparePage(page, opts, look);
    await startClock(page, opts.clicks);
    return page;
  } catch (err) {
    await page.close();
    throw err;
  }
}

async function measureTheme(browser, opts, pass, look) {
  const page = await themedPage(browser, opts, pass, look);
  try {
    return await cropAcrossClip(page, opts, pass);
  } finally {
    await page.close();
  }
}

async function recordTheme(browser, opts, pass, look, dir) {
  const page = await themedPage(browser, opts, pass, look);
  try {
    // The same probe the crop was measured with, so every recording's clock starts from the same state.
    await cropAcrossClip(page, opts, pass);
    let clock;
    let first;
    // The frames decide whether anything moved: a hook or an animation that changes no pixel in the crop is still.
    let moving = false;
    for (let i = 0; i < opts.frames; i++) {
      clock = await page.eval((ms) => window.__designSpecStep(ms), (i * 1000) / opts.fps);
      await paintFrame(page);
      const { data } = await page.send('Page.captureScreenshot', { format: 'png', clip: pass.clip, captureBeyondViewport: true }, 45000);
      first ??= data;
      moving ||= data !== first;
      writeFileSync(frameFile(dir, i), Buffer.from(data, 'base64'));
    }
    const brokenImages = await page.eval(() => [...document.images].filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.getAttribute('src')));
    return { stepping: clock.hook ? 'frame hook' : 'web animations', moving, brokenImages, pageErrors: page.consoleErrors };
  } finally {
    await page.close();
  }
}

function stackFilter(count) {
  const inputs = Array.from({ length: count }, (_, i) => `[${i}:v]`).join('');
  return count > 1 ? `${inputs}hstack=inputs=${count}[v]` : `${inputs}null[v]`;
}

function stripIndices(frames, count) {
  return Array.from({ length: count }, (_, i) => Math.round((i * (frames - 1)) / (count - 1)));
}

// One GIF and one MP4 for the pass, the modes side by side, and one key-frame strip per mode for the card,
// which is a still image and cannot play the GIF.
function encode(opts, base, dirs, themes) {
  const inputs = themes.flatMap((theme) => ['-framerate', String(opts.fps), '-i', join(dirs[theme], '%05d.png')]);
  const stack = stackFilter(themes.length);
  const gif = `${base}.gif`;
  const mp4 = `${base}.mp4`;
  ffmpeg([...inputs, '-filter_complex', `${stack};[v]split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a:diff_mode=rectangle`, '-loop', '0', gif]);
  // H.264 in yuv420p needs even dimensions; the pad adds at most one pixel.
  ffmpeg([...inputs, '-filter_complex', `${stack};[v]pad=ceil(iw/2)*2:ceil(ih/2)*2[m]`, '-map', '[m]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-movflags', '+faststart', mp4]);
  const pick = stripIndices(opts.frames, opts.strip).map((n) => `eq(n\\,${n})`).join('+');
  const strips = {};
  for (const theme of themes) {
    strips[theme] = `${base}-strip-${theme}.png`;
    ffmpeg(['-framerate', String(opts.fps), '-i', join(dirs[theme], '%05d.png'), '-vf', `select='${pick}',tile=${opts.strip}x1:padding=${STRIP_PADDING}:color=${STRIP_COLOUR}`, '-fps_mode', 'vfr', '-frames:v', '1', strips[theme]]);
  }
  return { gif, mp4, strips };
}

async function recordPass(browser, opts, pass, themes, looks) {
  const framesRoot = join(opts.out, `${pass.name}-frames`);
  rmSync(framesRoot, { recursive: true, force: true });
  const dirs = {};
  const stillThemes = [];
  let report;
  try {
    // One crop for every theme, holding each theme's box, so a panel larger in dark is not cut.
    const crops = [];
    for (const theme of themes) crops.push(await measureTheme(browser, opts, pass, looks[theme]));
    pass.clip = unionOf(crops);
    for (const theme of themes) {
      dirs[theme] = join(framesRoot, theme);
      mkdirSync(dirs[theme], { recursive: true });
      const seen = await recordTheme(browser, opts, pass, looks[theme], dirs[theme]);
      if (!seen.moving) stillThemes.push(theme);
      report ??= { ...seen, brokenImages: [], pageErrors: [] };
      report = { ...report, brokenImages: [...report.brokenImages, ...seen.brokenImages], pageErrors: [...new Set([...report.pageErrors, ...seen.pageErrors])] };
    }
    // A theme may be still on purpose, such as a static indicator in dark, so the clip fails only when no
    // theme moved. Under reduced motion a page that stops moving is the expected result, and the clip records it.
    if (stillThemes.length === themes.length && !opts.reducedMotion) {
      throw new Error('nothing moved: every frame of the clip is the same. Give a transition its trigger with --click, '
        + 'crop to the part that moves, or add a frame(ms) hook that draws the page at that time.');
    }
    const files = encode(opts, join(opts.out, pass.name), dirs, themes);
    return { ...files, scale: pass.scale, clip: pass.clip, ...report, moving: stillThemes.length < themes.length, stillThemes };
  } finally {
    if (!opts.keepFrames) rmSync(framesRoot, { recursive: true, force: true });
  }
}

// The colour modes are read from the page as it settles, with no hold on its animations.
async function readColorModes(browser, opts) {
  const { initScript, releaseHold, resumeHold, ...unheld } = opts;
  const detected = await detectColorModes(browser, unheld, opts.viewport);
  const { themes, report } = planColorModes(opts.themes, detected);
  console.error(`capture-motion: ${report.note} ${report.detail}`);
  return { themes, report, looks: detected.looks };
}

function passes(opts) {
  const list = [{ name: opts.name, selectors: opts.selectors, margin: opts.margin, scale: opts.scale }];
  if (opts.closeUp) list.push({ name: `${opts.name}-close`, selectors: [opts.closeUp.selector], margin: opts.closeUp.margin, scale: opts.closeUp.scale });
  return list;
}

async function main() {
  const opts = readOptions(process.argv.slice(2));
  if (!opts) {
    console.log(USAGE);
    return;
  }
  requireFfmpeg();
  mkdirSync(opts.out, { recursive: true });
  useBundledChromiumIfNeeded();
  // The scale is fixed when the browser launches, so each pass gets a browser at its own scale.
  // A page can choose its theme by resolution, so each pass also reads its own colour modes.
  const results = [];
  for (const pass of passes(opts)) {
    const browser = await launchBrowser({ scale: pass.scale });
    try {
      const { themes, looks, report } = await readColorModes(browser, opts);
      results.push({ ...await recordPass(browser, opts, pass, themes, looks), themes, colorModes: report });
    } finally {
      await browser.close();
    }
  }
  const [clip, close] = results;
  console.log(JSON.stringify({
    ...clip,
    ...(close && { closeUp: close }),
    fps: opts.fps,
    frames: opts.frames,
    durationMs: opts.durationMs,
    reducedMotion: opts.reducedMotion,
  }, null, 2));
}

// The vendored goto leaves its load-timeout timer armed, so an exit that waits for the event loop lingers.
main().then(() => process.exit(0), (err) => {
  console.error(`capture-motion: ${err.message}`);
  process.exit(1);
});
