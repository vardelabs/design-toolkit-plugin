// Page setup shared by capture.mjs and the ui-inspect skill, so a measured check sees the same page as the shot.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Page, sleep } from './cdp.mjs';

export const VIEWPORTS = { desktop: { width: 1280, height: 800 }, narrow: { width: 400, height: 800 } };
const FREEZE_CSS = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}';

export function parseViewport(spec) {
  if (VIEWPORTS[spec]) return { name: spec, ...VIEWPORTS[spec] };
  const m = /^(\d+)x(\d+)$/.exec(spec);
  if (!m) throw new Error(`viewport "${spec}": use desktop, narrow, or WIDTHxHEIGHT`);
  return { name: spec, width: Number(m[1]), height: Number(m[2]) };
}

export function parseTheme(theme) {
  if (theme !== 'light' && theme !== 'dark') throw new Error(`theme "${theme}": use light or dark`);
  return theme;
}

export function toUrl(target) {
  // A one-letter scheme is a Windows drive (C:\...), not a URL.
  return /^[a-z][a-z0-9+.-]+:/i.test(target) ? target : pathToFileURL(resolve(target)).href;
}

// A theme toggle saves its choice to storage, which pages in one browser context share, so each page gets
// its own context and a dark shot cannot turn the next light shot dark. A device scale factor of 0 keeps the
// one launchBrowser's `scale` gave the browser.
export async function openPage(browser, { width, height }) {
  const { browserContextId } = await browser.send('Target.createBrowserContext');
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  const page = new Page(browser, targetId, sessionId);
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.setViewport({ width, height, dsf: 0 });
  page.close = () => browser.send('Target.disposeBrowserContext', { browserContextId }, undefined, 5000).catch(() => {});
  return page;
}

async function waitForSelector(page, selector, option, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await page.eval((s) => !!document.querySelector(s), selector)) return;
    await sleep(100);
  }
  throw new Error(`${option} "${selector}" did not appear within ${timeoutMs}ms`);
}

// The app's own control switches the theme, so the page runs its own code and nothing is forced on it.
async function clickToggles(page, selectors) {
  for (const selector of selectors) {
    await waitForSelector(page, selector, '--theme-toggle');
    await page.eval((s) => document.querySelector(s).click(), selector);
    await settleFrame(page);
  }
}

// Two animation frames plus font readiness: the page is read only after a real paint of the final layout.
function settleFrame(page) {
  return page.eval(() => document.fonts.ready.then(() => new Promise((done) => {
    requestAnimationFrame(() => requestAnimationFrame(done));
  })));
}

// `look` is how to reach a colour mode: the colour scheme to request, and whether to click the app's toggle.
// A still shot freezes every animation and asks for reduced motion, so it never catches a transition
// halfway. A motion capture (`opts.motion`) keeps both running, and asks for reduced motion only when that
// is the state it records (`opts.reducedMotion`). `opts.initScript` runs in the page before its own scripts.
// `opts.releaseHold` and `opts.resumeHold` let new animations run free while --wait-for waits, and from a
// theme toggle's click to the end of the settle. One already held stays paused.
export async function preparePage(page, opts, look) {
  const reduce = !opts.motion || opts.reducedMotion;
  await page.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: look.scheme }, { name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }],
  });
  if (opts.cookies) await page.send('Network.setCookies', { cookies: opts.cookies });
  if (opts.initScript) await page.send('Page.addScriptToEvaluateOnNewDocument', { source: opts.initScript });
  await page.goto(opts.url, { settleMs: 0 });
  if (!opts.motion) {
    await page.eval((css) => document.head.appendChild(Object.assign(document.createElement('style'), { textContent: css })), FREEZE_CSS);
  }
  if (opts.waitFor) {
    if (opts.releaseHold) await opts.releaseHold(page);
    await waitForSelector(page, opts.waitFor, '--wait-for');
    if (opts.resumeHold) await opts.resumeHold(page);
  }
  // A server-rendered control can exist before hydration gives it a click handler, so the page settles before
  // the click as well as after it.
  if (look.toggle) {
    await sleep(opts.settleMs);
    await settleFrame(page);
    if (opts.releaseHold) await opts.releaseHold(page);
    await clickToggles(page, opts.themeToggles);
  }
  // Script-driven states leave focus where the script put it, drawing a ring a person never sees.
  if (opts.blur) await page.eval(() => document.activeElement && document.activeElement.blur());
  await sleep(opts.settleMs);
  await settleFrame(page);
  if (look.toggle && opts.resumeHold) await opts.resumeHold(page);
}

// Several selectors crop to the union of their boxes, so a menu that overflows its dialog fits without a wide margin.
export async function clipFor(page, selectors, margin) {
  const found = await page.eval((list) => {
    const doc = document.documentElement;
    const boxes = list.map((s) => {
      const el = document.querySelector(s);
      if (!el) return { missing: s };
      const r = el.getBoundingClientRect();
      return { x: r.left + scrollX, y: r.top + scrollY, right: r.right + scrollX, bottom: r.bottom + scrollY };
    });
    return { boxes, pageW: doc.scrollWidth, pageH: doc.scrollHeight };
  }, selectors);
  const missing = found.boxes.find((b) => b.missing);
  if (missing) throw new Error(`--selector "${missing.missing}" matched nothing`);
  const x = Math.max(0, Math.min(...found.boxes.map((b) => b.x)) - margin);
  const y = Math.max(0, Math.min(...found.boxes.map((b) => b.y)) - margin);
  const right = Math.min(found.pageW, Math.max(...found.boxes.map((b) => b.right)) + margin);
  const bottom = Math.min(found.pageH, Math.max(...found.boxes.map((b) => b.bottom)) + margin);
  return { x, y, width: right - x, height: bottom - y, scale: 1 };
}
