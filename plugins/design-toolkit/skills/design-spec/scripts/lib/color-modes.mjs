// Finds which colour modes a page really ships, so review material never shows a theme the product lacks.
// The rendered page decides: a theme attribute in the markup, or dark rules in a framework's CSS, prove
// nothing unless something the app runs puts them in force.
import { openPage, preparePage } from './page.mjs';
import { decodePng } from './png.mjs';

const MODES = ['light', 'dark'];
const GRID = [0.2, 0.5, 0.8];
const GRID_SHOT_SCALE = 0.25;
// 0.18 is the luminance of a mid grey (L* 50).
const MID_GREY = 0.18;

const linear = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminance = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

// Runs in the page: whether each point shows a picture (an image element, or a background url) and not the ground,
// read down the stack of elements there to the first one that paints an opaque colour. A translucent shade still
// lets the picture under it show. The hit test skips a layer that takes no pointer events, so every layer takes them
// while it runs; the page is closed after this read.
function mediaAtPoints(points) {
  const seeThrough = (colour) => {
    if (colour === 'transparent') return true;
    const alpha = colour.match(/^rgba\((?:[^,]*,){3}\s*([\d.]+)(%?)\s*\)$/) || colour.match(/\/\s*([\d.]+)(%?)\s*\)$/);
    return Boolean(alpha) && parseFloat(alpha[1]) < (alpha[2] ? 100 : 1);
  };
  // Opacity applies to the whole subtree, so a parent's opacity also lets the layer below show.
  const composites = (el) => {
    for (let n = el; n; n = n.parentElement) {
      const style = getComputedStyle(n);
      if (parseFloat(style.opacity) < 1 || style.mixBlendMode !== 'normal') return true;
    }
    return false;
  };
  // A gradient hides what is under it unless one of its colour stops lets the layer below show.
  const hidesBelow = (layer) => {
    if (!/gradient\(/.test(layer) || /transparent/.test(layer)) return false;
    const alphas = [...layer.matchAll(/rgba\((?:[^,)]*,){3}\s*([\d.]+)(%?)\s*\)|\/\s*([\d.]+)(%?)\s*\)/g)];
    return alphas.every(([, a1, p1, a2, p2]) => parseFloat(a1 ?? a2) >= (p1 || p2 ? 100 : 1));
  };
  // A background-image value split into its layers, top first, at the commas outside any parentheses.
  const layersOf = (image) => {
    const layers = [];
    let depth = 0;
    let from = 0;
    for (let i = 0; i < image.length; i++) {
      if (image[i] === '(') depth++;
      else if (image[i] === ')') depth--;
      else if (image[i] === ',' && depth === 0) {
        layers.push(image.slice(from, i));
        from = i + 1;
      }
    }
    return [...layers, image.slice(from)];
  };
  // A pseudo-element's box is not in the element list, so it is placed from its own computed style: a positioned one
  // by its offsets, any other by whether it is as large as the element it sits in.
  const pseudoCovers = (el, pseudo, x, y) => {
    const style = getComputedStyle(el, pseudo);
    if (style.display === 'none' || style.visibility !== 'visible' || parseFloat(style.opacity) === 0) return false;
    if (style.content === 'none' || style.content === 'normal') return false;
    const [width, height, left, top] = [style.width, style.height, style.left, style.top].map(parseFloat);
    if (!(width > 0 && height > 0)) return false;
    const placed = !Number.isNaN(left) && !Number.isNaN(top);
    if (placed && style.position === 'fixed') return x >= left && x <= left + width && y >= top && y <= top + height;
    if (placed && style.position === 'absolute') {
      // Offsets count from the padding box of the nearest positioned ancestor, or of the page when there is none.
      let host = el;
      while (host && getComputedStyle(host).position === 'static') host = host.parentElement;
      const rect = host ? host.getBoundingClientRect() : { left: -scrollX, top: -scrollY };
      const [x0, y0] = [rect.left + (host?.clientLeft ?? 0) + left, rect.top + (host?.clientTop ?? 0) + top];
      return x >= x0 && x <= x0 + width && y >= y0 && y <= y0 + height;
    }
    const box = el.getBoundingClientRect();
    return width >= box.width * 0.9 && height >= box.height * 0.9;
  };
  // Whether the element paints a picture at the point, reading its layers top down: a picture shows, and an opaque
  // gradient hides whatever is under it. Null when its images decide nothing.
  const pictureAt = (el, x, y) => {
    if (/^(IMG|VIDEO|CANVAS|PICTURE|IFRAME|OBJECT|EMBED)$/.test(el.tagName)) return true;
    for (const pseudo of ['::before', '::after']) {
      if (/url\(/.test(getComputedStyle(el, pseudo).backgroundImage) && pseudoCovers(el, pseudo, x, y)) return true;
    }
    for (const layer of layersOf(getComputedStyle(el).backgroundImage)) {
      if (/url\(/.test(layer)) return true;
      if (hidesBelow(layer) && !composites(el)) return false;
    }
    return null;
  };
  const showsMedia = (x, y) => {
    for (const el of document.elementsFromPoint(x, y)) {
      const picture = pictureAt(el, x, y);
      if (picture !== null) return picture;
      if (!seeThrough(getComputedStyle(el).backgroundColor) && !composites(el)) return false;
    }
    return false;
  };
  const hitEveryLayer = Object.assign(document.createElement('style'), {
    textContent: '*, *::before, *::after { pointer-events: auto !important; }',
  });
  document.documentElement.append(hitEveryLayer);
  return points.map(([x, y]) => showsMedia(x, y));
}

// The mode is read from rendered pixels under a grid of points, since an app may paint its theme on a wrapper,
// as a colour, a gradient, an image or a layer that takes no pointer events, and leave <body> white. A point over a
// photo shows the photo, not the theme, so only the other points vote, unless every point is over one.
async function renderedMode(page, viewport) {
  const shot = decodePng(await page.screenshot({ format: 'png', clip: { x: 0, y: 0, width: viewport.width, height: viewport.height, scale: GRID_SHOT_SCALE } }));
  const pixelAt = (fx, fy) => {
    const i = (Math.floor(shot.height * fy) * shot.width + Math.floor(shot.width * fx)) * shot.channels;
    return [shot.pixels[i], shot.pixels[i + 1], shot.pixels[i + 2]];
  };
  const grid = GRID.flatMap((fx) => GRID.map((fy) => [fx, fy]));
  const media = await page.eval(mediaAtPoints, grid.map(([fx, fy]) => [viewport.width * fx, viewport.height * fy]));
  const points = grid.map(([fx, fy]) => pixelAt(fx, fy));
  const ground = points.filter((_, i) => !media[i]);
  const voters = ground.length ? ground : points;
  const darkPoints = voters.filter((p) => luminance(p) < MID_GREY).length;
  return darkPoints > voters.length / 2 ? 'dark' : 'light';
}

// Runs in the page: the root's own colours, and the stylesheet scan that explains the verdict.
function rootAndScan() {
  // A computed colour keeps its own syntax (oklch, color-mix), so a canvas pixel turns each into sRGB.
  const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const toRgb = (colour) => {
    pen.clearRect(0, 0, 1, 1);
    // A colour the canvas cannot parse leaves fillStyle as it was, so start each read from transparent.
    pen.fillStyle = 'transparent';
    pen.fillStyle = colour;
    pen.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
    return a > 127 ? [r, g, b] : null;
  };
  const opaque = (node) => toRgb(getComputedStyle(node).backgroundColor);
  // The canvas takes the root's background, else <body>'s, which spreads past a short body to the whole
  // window, else the colour-scheme's default.
  const root = document.documentElement;
  const canvasIsDark = (scheme) => /\bdark\b/.test(scheme) && (!/\blight\b/.test(scheme) || matchMedia('(prefers-color-scheme: dark)').matches);
  const canvas = opaque(root) || (document.body && opaque(document.body))
    || (canvasIsDark(getComputedStyle(root).colorScheme) ? [0, 0, 0] : [255, 255, 255]);
  // Only <html> and <body>: their colours hold still between loads, where ads and live content do not.
  const rootPaint = [root, document.body].filter(Boolean).map((n) => {
    const style = getComputedStyle(n);
    return `${style.backgroundColor} ${style.backgroundImage} ${style.color}`;
  }).join('|');
  // How light the root's ground is: a gradient's stops where one paints over it, else the canvas colour. An
  // image the check cannot read counts as unchanged.
  const gradientStops = [root, document.body].filter(Boolean)
    .map((n) => getComputedStyle(n).backgroundImage)
    .map((image) => (/gradient\(/.test(image) ? image.match(/(?:rgba?|hsla?|oklch|oklab|lch|lab|hwb|color)\([^()]*\)/g) || [] : []))
    .find((stops) => stops.length)?.map(toRgb).filter(Boolean);
  const rootGround = gradientStops?.length ? gradientStops : [canvas];

  const dark = /prefers-color-scheme\s*:\s*dark/;
  const scan = { rules: 0, unreadable: 0 };
  const visit = (sheet) => {
    if (dark.test(sheet.media?.mediaText || '')) scan.rules++;
    let rules;
    try {
      rules = sheet.cssRules;
    } catch {
      scan.unreadable++;
      return;
    }
    walk(rules);
  };
  const walk = (rules) => {
    for (const rule of rules) {
      if (rule.styleSheet) visit(rule.styleSheet);
      else if (dark.test(rule.media?.mediaText || '')) scan.rules++;
      if (rule.cssRules) walk(rule.cssRules);
    }
  };
  [...document.styleSheets].forEach(visit);
  return { rootPaint, rootGround, scan };
}

// A page can keep a dark hero over the first screen in both modes, so a root that turns darker also counts. Only
// darker: content a script swaps in after load changes the root on one load and not the other, and must never
// put a light page under the Dark label.
function turnsDarker(from, to) {
  return from.rootPaint !== to.rootPaint && to.rootLightness < from.rootLightness - 0.05;
}

async function readPage(browser, opts, viewport, look) {
  const page = await openPage(browser, { width: viewport.width, height: viewport.height });
  try {
    await preparePage(page, opts, look);
    const { rootPaint, rootGround, scan } = await page.eval(rootAndScan);
    const rootLightness = rootGround.reduce((sum, c) => sum + luminance(c), 0) / rootGround.length;
    return { mode: await renderedMode(page, viewport), rootPaint, rootLightness, scan };
  } finally {
    await page.close();
  }
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function oneMode(only, scan) {
  const why = [`The page reads ${only} with either colour scheme requested`];
  if (scan.rules) why.push(`it has ${plural(scan.rules, 'prefers-color-scheme rule')}, and none changes it`);
  if (scan.unreadable) why.push(`${plural(scan.unreadable, 'cross-origin stylesheet')} could not be scanned`);
  return {
    modes: [only],
    looks: { [only]: { scheme: 'light' } },
    support: `${only === 'light' ? 'Dark' : 'Light'} mode: not supported`,
    detail: `${why.join('; ')}.`,
  };
}

// Returns the modes the page ships, how to reach each one, what the app supports, and the evidence.
export async function detectColorModes(browser, opts, viewport) {
  const light = await readPage(browser, opts, viewport, { scheme: 'light' });
  const dark = await readPage(browser, opts, viewport, { scheme: 'dark' });
  if (light.mode !== dark.mode || turnsDarker(light, dark)) {
    // Each mode is reached by the scheme that rendered it; with no change of mode, by the scheme's own name.
    const inverted = light.mode === 'dark' && dark.mode === 'light';
    return {
      modes: MODES,
      looks: { light: { scheme: inverted ? 'dark' : 'light' }, dark: { scheme: inverted ? 'light' : 'dark' } },
      support: 'Dark mode: follows the system setting',
      detail: 'The page changes its colours when dark is requested (prefers-color-scheme).',
    };
  }
  if (opts.themeToggles.length) {
    const toggled = await readPage(browser, opts, viewport, { scheme: 'light', toggle: true });
    const switched = light.mode === 'light'
      ? toggled.mode === 'dark' || turnsDarker(light, toggled)
      : toggled.mode === 'light' || turnsDarker(toggled, light);
    if (!switched) {
      throw new Error(`--theme-toggle ${opts.themeToggles.join(' then ')} did not change the page's colours`);
    }
    return {
      modes: MODES,
      looks: light.mode === 'light'
        ? { light: { scheme: 'light' }, dark: { scheme: 'light', toggle: true } }
        : { light: { scheme: 'light', toggle: true }, dark: { scheme: 'light' } },
      support: 'Dark mode: switched with the app\'s own control',
      detail: `--theme-toggle ${opts.themeToggles.join(' then ')} changes the page's colours.`,
    };
  }
  return oneMode(light.mode, light.scan);
}

// The themes to shoot, those asked for or else every mode the page ships, and the report the shots carry: the
// note is for the reviewer and prints on the card or sheet, the detail is for the person running the capture.
// Asking for a mode the page lacks fails, since a shot of it would show the other mode under the wrong label.
export function planColorModes(requested, detected) {
  const themes = requested ?? detected.modes;
  const missing = themes.find((t) => !detected.modes.includes(t));
  if (missing) throw new Error(`--theme ${missing}: ${detected.support}. ${detected.detail}`);
  const captured = themes.length === 1 ? `${themes[0]} only` : themes.join(' and ');
  return { themes, report: { modes: themes, note: `${detected.support}, captured ${captured}.`, detail: detected.detail } };
}
