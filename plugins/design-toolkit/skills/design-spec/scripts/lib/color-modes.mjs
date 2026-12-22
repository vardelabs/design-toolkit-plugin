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

// Runs in the page: readies it to paint every picture (an image element, or a url() background) as one solid colour in
// the same box, through `window.paintPictures(colour)`. A point whose pixel changes with that colour shows a picture,
// so the browser itself answers for size, repeat, clip, position, transform, opacity and blending. Animations stop, so
// nothing else changes between two shots. The page is closed after this read.
async function readyPictures() {
  document.getAnimations().forEach((animation) => animation.pause());
  const loaded = (src) => Promise.race([
    new Promise((done) => {
      const img = new Image();
      img.onload = () => done(img);
      img.onerror = () => done(null);
      img.src = src;
    }),
    new Promise((done) => setTimeout(done, 3000, null)),
  ]);
  // A background-image value split into its layers, top first, at the commas outside any quotes or parentheses. Both
  // reads step from mark to mark, since a pattern over a whole data: URL overflows the regex stack at a few megabytes.
  const layersOf = (image) => {
    const layers = [];
    let depth = 0;
    let quoted = false;
    let from = 0;
    for (const { 0: mark, index } of image.matchAll(/\\[^]|["(),]/g)) {
      if (mark === '"') quoted = !quoted;
      else if (quoted) continue;
      else if (mark === '(') depth++;
      else if (mark === ')') depth--;
      else if (mark === ',' && depth === 0) {
        layers.push(image.slice(from, index));
        from = index + 1;
      }
    }
    return [...layers, image.slice(from)];
  };
  const pictureIn = (layer) => {
    const open = layer.indexOf('url("');
    if (open < 0) return null;
    const from = open + 'url("'.length;
    const close = layer.slice(from).matchAll(/\\[^]|"/g).find(([mark]) => mark === '"');
    return layer.slice(from, from + close.index).replace(/\\([^])/g, '$1');
  };
  // The SVG attributes that give a solid the picture's own sizing. An SVG picture may have only a ratio, or no size at
  // all, and then scales to its box, yet its natural size still reads as numbers, so its layout as an <img> decides.
  const FRAME = 1000;
  const sizingOf = (img) => {
    const { naturalWidth, naturalHeight } = img;
    const frame = document.body.appendChild(document.createElement('div'));
    frame.style.cssText = `all: initial !important; display: block !important; position: fixed !important; visibility: hidden !important; width: ${FRAME}px !important`;
    frame.append(img);
    // Offset sizes leave out a transform or zoom on the page, which a client rect would include.
    const boxAt = (height) => {
      img.style.cssText = `all: initial !important; display: block !important; height: ${height} !important`;
      return { width: img.offsetWidth, height: img.offsetHeight };
    };
    const own = boxAt('auto');
    const hasRatio = boxAt(`${own.height * 2}px`).width !== own.width;
    frame.remove();
    if (!hasRatio) return `${naturalWidth === 300 ? '' : `width="${naturalWidth}"`} ${naturalHeight === 150 ? '' : `height="${naturalHeight}"`}`;
    const fillsFrame = own.width === FRAME && naturalWidth !== FRAME;
    return fillsFrame ? `viewBox="0 0 ${own.width} ${own.height}"` : `width="${naturalWidth}" height="${naturalHeight}"`;
  };
  const solid = (sizing, colour) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" ${sizing}><rect width="100%" height="100%" fill="${colour}"/></svg>`)}`;

  const backgrounds = [];
  const boxes = [];
  for (const el of document.querySelectorAll('*')) {
    if (/^(IMG|VIDEO|CANVAS|IFRAME|OBJECT|EMBED)$/.test(el.tagName)) boxes.push({ el, width: el.offsetWidth, height: el.offsetHeight, across: el.clientWidth / 2, down: el.clientHeight / 2 });
    for (const pseudo of ['', '::before', '::after']) {
      const image = getComputedStyle(el, pseudo || null).backgroundImage;
      if (image.includes('url(')) backgrounds.push({ el, pseudo, layers: layersOf(image) });
    }
  }
  const sizings = new Map();
  const sources = new Set(backgrounds.flatMap(({ layers }) => layers.map(pictureIn)).filter(Boolean));
  await Promise.all([...sources].map(async (src) => {
    const img = await loaded(src);
    if (img) sizings.set(src, sizingOf(img));
  }));

  // The first layer in the page wins over every other !important rule, and only a stylesheet reaches a pseudo-element.
  const sheet = document.createElement('style');
  document.head.prepend(sheet);
  const force = (el, styles) => Object.entries(styles).forEach(([name, value]) => el.style.setProperty(name, value, 'important'));
  window.paintPictures = async (colour) => {
    const painted = (layer) => {
      const src = pictureIn(layer);
      if (!src) return layer;
      return sizings.has(src) ? `url("${solid(sizings.get(src), colour)}")` : 'none';
    };
    const rules = [];
    backgrounds.forEach(({ el, pseudo, layers }, i) => {
      const image = layers.map(painted).join(',');
      if (!pseudo) return force(el, { transition: 'none', 'background-image': image });
      el.setAttribute(`data-picture-${pseudo.slice(2)}`, i);
      return rules.push(`[data-picture-${pseudo.slice(2)}="${i}"]${pseudo} { transition: none !important; background-image: ${image} !important; }`);
    });
    sheet.textContent = `@layer design-toolkit-pictures { ${rules.join('\n')} }`;
    // Padding that fills the box leaves the element's own content no room, and moves nothing around it.
    for (const { el, width, height, across, down } of boxes) {
      force(el, { transition: 'none', 'box-sizing': 'border-box', width: `${width}px`, height: `${height}px`, padding: `${down}px ${across}px`, background: colour });
    }
    await Promise.all([...sizings.values()].map((sizing) => loaded(solid(sizing, colour))));
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  };
}

// The least change in a pixel, out of 255, that counts as a picture showing between black and white.
const PICTURE_SHOWS = 8;

// The mode is read from rendered pixels under a grid of points, since an app may paint its theme on a wrapper,
// as a colour, a gradient, an image or a layer that takes no pointer events, and leave <body> white. A point over a
// photo shows the photo, not the theme, so only the other points vote, unless every point is over one.
async function renderedMode(page, viewport) {
  const clip = { x: 0, y: 0, width: viewport.width, height: viewport.height, scale: GRID_SHOT_SCALE };
  const gridPixels = async () => {
    const shot = decodePng(await page.screenshot({ format: 'png', clip }));
    return GRID.flatMap((fx) => GRID.map((fy) => {
      const i = (Math.floor(shot.height * fy) * shot.width + Math.floor(shot.width * fx)) * shot.channels;
      return [shot.pixels[i], shot.pixels[i + 1], shot.pixels[i + 2]];
    }));
  };
  await page.eval(readyPictures);
  const points = await gridPixels();
  await page.eval(() => window.paintPictures('#000'));
  const black = await gridPixels();
  await page.eval(() => window.paintPictures('#fff'));
  const white = await gridPixels();
  const ground = points.filter((_, i) => black[i].every((c, k) => Math.abs(c - white[i][k]) < PICTURE_SHOWS));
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
    // A content security policy can refuse the solid pictures the vote paints.
    await page.send('Page.setBypassCSP', { enabled: true });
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
