import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { Browser, findChrome } from './cdp.mjs';
import { findPlaywrightChromium } from './playwright-chromium.mjs';

// Ubuntu 23.10+ blocks the unprivileged user namespaces Chromium's sandbox needs; Playwright passes --no-sandbox on Linux for the same reason.
const NO_SANDBOX = /No usable sandbox/i;
const USERNS_RESTRICTION = '/proc/sys/kernel/apparmor_restrict_unprivileged_userns';
// Under load a headless Chrome now and then never prints its DevTools line; a fresh launch starts within a few seconds.
const STALLED = /did not start within/;

const CHROME_FOR_TESTING_APP = /\/Google Chrome for Testing\.app\//;
const HEADLESS_SHELL = /\/chrome-headless-shell$/;

// cdp.mjs stays byte-identical to upstream, so the Playwright fallback reaches it through CHROME_PATH.
// On macOS the Chrome for Testing app shows a Dock icon and a menu bar item on each launch, even headless, so a
// CHROME_PATH aimed at it moves to Playwright's headless shell when one is installed.
export function useBundledChromiumIfNeeded(env = process.env, findInstalled = findChrome, findBundled = findPlaywrightChromium, platform = process.platform) {
  const explicit = env.CHROME_PATH || env.PUPPETEER_EXECUTABLE_PATH;
  if (platform === 'darwin' && CHROME_FOR_TESTING_APP.test(explicit ?? '')) {
    const shell = findBundled();
    if (HEADLESS_SHELL.test(shell ?? '')) {
      env.CHROME_PATH = shell;
      return;
    }
  }
  if (findInstalled()) return;
  const bundled = findBundled();
  if (bundled) env.CHROME_PATH = bundled;
}

export function hostRestrictsUserNamespaces(platform = process.platform, read = (path) => readFileSync(path, 'utf8')) {
  if (platform !== 'linux') return false;
  try {
    return read(USERNS_RESTRICTION).trim() === '1';
  } catch {
    return false;
  }
}

// cdp.mjs keeps only the last 600 characters of stderr, and the abort's stack trace can push the FATAL line out of them.
function sandboxBlocked(err, restricted) {
  return NO_SANDBOX.test(err.message) || (restricted() && /exited early/.test(err.message));
}

let launches = 0;

// Chrome ignores a switch it does not know, so a unique one marks the process this attempt spawned.
function launchTag() {
  launches += 1;
  return `--design-toolkit-launch=${process.pid}-${launches}`;
}

export function childPids(tag, platform = process.platform, run = (args) => execFileSync('pgrep', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })) {
  if (platform === 'win32') return [];
  try {
    return run(['-P', String(process.pid), '-f', '--', tag]).split('\n').filter(Boolean).map(Number);
  } catch {
    return [];
  }
}

function killQuietly(pid) {
  try {
    process.kill(pid, 'SIGKILL');
  } catch {}
}

function tagged(opts) {
  return { ...opts, extraArgs: [...(opts.extraArgs ?? []), launchTag()] };
}

const FATAL_SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];

// Runs cleanup when the script exits or takes a fatal signal, then lets the signal end the script. SIGKILL cannot be caught.
export function onFatalExit(cleanup, host = process) {
  const onSignal = (signal) => {
    detach();
    cleanup();
    host.kill(host.pid, signal);
  };
  function detach() {
    host.removeListener('exit', cleanup);
    for (const signal of FATAL_SIGNALS) host.removeListener(signal, onSignal);
  }
  host.on('exit', cleanup);
  for (const signal of FATAL_SIGNALS) host.on(signal, onSignal);
  return detach;
}

// Chrome outlives a script that ends before browser.close() finishes, and is left with no parent.
export function closeOnExit(browser, host = process) {
  if (!browser?.proc) return browser;
  const detach = onFatalExit(() => {
    try {
      browser.proc.kill('SIGKILL');
    } catch {}
  }, host);
  const close = browser.close.bind(browser);
  browser.close = async () => {
    try {
      return await close();
    } finally {
      detach();
    }
  };
  return browser;
}

// cdp.mjs never kills the Chrome it spawned when a launch fails, so a failed or interrupted attempt kills the child that carries its tag.
async function launchGuarded(launch, opts, { children, kill, host }) {
  const attempt = tagged(opts);
  const reap = () => {
    for (const pid of children(attempt.extraArgs.at(-1))) kill(pid);
  };
  const detach = onFatalExit(reap, host);
  try {
    return closeOnExit(await launch(attempt), host);
  } catch (err) {
    reap();
    throw err;
  } finally {
    detach();
  }
}

async function launchRetryingStall(launch, opts, { warn, ...deps }) {
  try {
    return await launchGuarded(launch, opts, deps);
  } catch (err) {
    if (!STALLED.test(err.message)) throw err;
    warn('capture: Chrome did not start, so the capture tries once more with a fresh profile.');
    return launchGuarded(launch, opts, deps);
  }
}

// An emulated device scale factor snaps a row's icons and text to whole CSS pixels, up to 0.5px from where a
// real render puts them, so the scale is a launch switch and openPage leaves it alone.
export async function launchBrowser({
  scale,
  launch = (opts) => Browser.launch(opts),
  warn = console.error,
  restricted = hostRestrictsUserNamespaces,
  children = childPids,
  kill = killQuietly,
  host = process,
} = {}) {
  const scaleArgs = scale ? [`--force-device-scale-factor=${scale}`] : [];
  const attempt = (opts) => launchRetryingStall(launch, opts, { warn, children, kill, host });
  try {
    return await attempt(scaleArgs.length ? { extraArgs: scaleArgs } : {});
  } catch (err) {
    if (!sandboxBlocked(err, restricted)) throw err;
    warn('capture: this host blocks the Chromium sandbox, so the capture runs with --no-sandbox. Capture only pages you trust.');
    return attempt({ extraArgs: ['--no-sandbox', ...scaleArgs] });
  }
}
