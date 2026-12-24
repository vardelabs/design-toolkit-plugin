// Adapted from taste-skill scripts/lint.mjs (MIT, see LICENSE and UPSTREAM), and below it from Impeccable's detector
// rules (Apache-2.0, see ../../references/impeccable/). Each rule names the modes it
// runs in: "site" holds the marketing house rules, "app" the tells that hold on an application screen too.
// An app is allowed borders, shadows on overlays, mono for data, and whatever palette its brand chose, except the
// two palettes a generator picks by default: violet, and the cream, serif and earth-accent look.
//
// area: the step in the fix order a finding belongs to, so the audit lists the biggest problems first.

export const AREAS = ['idea', 'hierarchy', 'composition', 'type', 'imagery', 'colour', 'detail', 'motion'];

const BOTH = ['app', 'site'];
const SITE = ['site'];

// A rule with `unless` stays quiet when that pattern shows on the line, or `unlessAbove` on one of the two lines
// above it that no later line closes. Rendering an element only under a condition is the one sign in source that
// the state it shows can change. A line above governs the element only when it opens a block, not when its
// condition or tag closes on that line. `unlessTag` reads the whole tag a prop belongs to, however many lines it spans.
const CONDITIONAL = /&&|\?\s*[(<]|\bv-(if|show)\b|\{#if\b|\*ngIf\b|\bx-show\b/;
const OPENS_CONDITIONAL = /(?:&&|\?)\s*\(?\s*$|\{#if\b[^}\n]*\}\s*$|^(?![^\n]*(?:<\/|\/>))[^\n]*(?:\bv-(?:if|show)\b|\*ngIf\b|\bx-show\b)/m;
const NOT_A_STATUS = /<(button|option|a|td)\b|role\s*=\s*["'](tab|option|radio)["']/;
const EMPTY_OR_ERROR = /<\w*(?:Empty|Error|Alert)|\bclass(?:Name)?=["'][^"']*\b(?:empty|error|alert)\b|role\s*=\s*["']alert/;
const anyOf = (...patterns) => new RegExp(patterns.map((re) => re.source).join('|'), 'm');

export const RULES = [
  { level: 'FAIL', id: 'mono', modes: SITE, area: 'type', re: /\bfont-mono\b|font-family\s*:[^;{}]*(mono\b|monospace|Courier|Consolas|Menlo|Monaco)|(JetBrains|Geist|IBM\+?Plex|Space|DM|Roboto|Fragment|Azeret|Red\+?Hat|Martian|Commit|Departure|Fira)[+_ ]?Mono|Geist_Mono|GeistMono|Fira[+ ]Code|ui-monospace/i, message: 'Monospace type outside code.' },
  { level: 'FAIL', id: 'gradient', modes: SITE, area: 'colour', re: /(linear|radial|conic)-gradient\(|\bbg-(gradient|linear|radial|conic)-|\b(from|via)-(?!\[?0)[a-z]+-\d{2,3}\b/, message: 'Gradient fill. Use a flat colour or a real image; a neutral scrim over a photo is the one exception.' },
  { level: 'FAIL', id: 'gradient-text', modes: BOTH, area: 'colour', re: /bg-clip-text|background-clip\s*:\s*text|text-transparent/, message: 'Gradient or clipped text. Use a solid colour.' },
  { level: 'FAIL', id: 'shadow', modes: SITE, area: 'detail', re: /box-shadow\s*:\s*(?!none|0 0 #0000|var\(--tw)|\bshadow(-(sm|md|lg|xl|2xl|inner|\[[^\]]+\]))?(?=["'\s`])(?<!-shadow)|drop-shadow\(|\bdrop-shadow(-|\b)|text-shadow\s*:\s*(?!none)/, message: 'Shadow on an element at rest. Only real overlays (menu, dialog, sticky bar) carry one.' },
  { level: 'FAIL', id: 'numbering', modes: SITE, area: 'hierarchy', re: />\s*[(\[]?0[1-9][)\]]?\.?\s*<|["'`]\s*0[1-9]\s*["'`]|decimal-leading-zero|>\s*(Step|Phase|No\.?|Chapter)\s*0?\d\s*</i, message: 'Decorative index numbering (01, 02, 03).' },
  { level: 'FAIL', id: 'eyebrow', modes: SITE, area: 'hierarchy', re: /class(Name)?\s*=\s*["'`{][^"'`}]*\b(eyebrow|kicker|overline|pretitle|pre-title|suptitle|sup-title|tagline-label|section-label|section-tag)\b|\.(eyebrow|kicker|overline|pretitle|section-label|section-tag)\b\s*[{,]/i, message: 'Eyebrow or kicker label above a heading.' },
  { level: 'FAIL', id: 'micro-label', modes: BOTH, area: 'type', re: /(?=[^"'`]*\buppercase\b)(?=[^"'`]*\btracking-(wide|wider|widest|\[[^\]]+\])\b)(?=[^"'`]*\btext-(xs|\[1[0-3]px\]|\[0?\.[67]\d*rem\])\b)[^"'`]+/, message: 'Tiny uppercase letter-spaced label.' },
  { level: 'FAIL', id: 'purple', modes: BOTH, area: 'colour', re: /\b(bg|text|from|to|via|border|ring|fill|stroke|shadow|decoration|outline)-(purple|violet|indigo|fuchsia)-\d{2,3}\b|#(6366f1|8b5cf6|7c3aed|a855f7|4f46e5|a78bfa|818cf8|9333ea|6d28d9|c084fc)\b/i, message: 'Indigo or violet: the generated-page accent.' },
  { level: 'FAIL', id: 'claude-palette', modes: SITE, area: 'colour', re: /#(d97757|da7756|c15f3c|cc785c|bd5d3a|f0eee6|faf9f5|f5f4ed|eeece2|e8e6dc)\b/i, message: 'Assistant-brand cream or terracotta colour.' },
  { level: 'FAIL', id: 'emoji', modes: BOTH, area: 'imagery', re: /[\u{1F300}-\u{1FAFF}\u{2700}-\u{27BF}\u{2600}-\u{26FF}]/u, message: 'Emoji used as UI. Use words or a real icon.' },
  { level: 'FAIL', id: 'lorem', modes: BOTH, area: 'idea', re: /lorem ipsum|dolor sit amet/i, message: 'Placeholder copy shipped.' },
  { level: 'FAIL', id: 'hairline', modes: SITE, area: 'detail', re: /<hr\b|\bdivide-[xy](-\d|\b)|\b(h|w)-px\b|border-(top|bottom|left|right)\s*:\s*(0?\.5|1)px|\bborder-[tblrxy](?![-\w])|\bborder-[tblrxy]-(?!0\b|none)\[?1?(px)?\]?(?=["'\s`])|height\s*:\s*1px/, message: 'Thin rule or divider line. Separate with space, tone, or scale.' },
  { level: 'WARN', id: 'outlined-box', modes: SITE, area: 'detail', re: /border\s*:\s*1px\s+solid|\bborder\b(?=[^"'`]*\brounded)/, message: 'A 1px outlined box. Prefer a filled surface or no box.' },
  { level: 'WARN', id: 'glass', modes: BOTH, area: 'detail', re: /backdrop-blur|backdrop-filter\s*:/, message: 'Backdrop blur. One sticky bar at most; glass cards are a tell.' },
  { level: 'WARN', id: 'copy', modes: BOTH, area: 'idea', re: /\b(unlock|unleash|supercharge|seamless(ly)?|elevate|empower(s|ing)?|revolutioni[sz]e|game[- ]chang(er|ing)|cutting[- ]edge|next[- ]gen(eration)?|world[- ]class|best[- ]in[- ]class|all[- ]in[- ]one|effortless(ly)?|blazing(ly)?[- ]fast|lightning[- ]fast|reimagin(e|ed|ing)|delve|tapestry|leverage|synergy|streamline|robust|holistic|turbocharge|transform the way|take your .{1,30} to the next level|say goodbye to|in today'?s|the future of|built for the modern|more than (just )?a)\b/i, message: 'Stock marketing phrase. Say the specific thing it does.' },
  { level: 'WARN', id: 'cta-copy', modes: BOTH, area: 'idea', re: />\s*(Learn more|Get started|Click here|Read more|Discover more|Explore now|Submit)\s*</i, message: 'Generic button label. Name the action or the thing.' },
  { level: 'WARN', id: 'oops-copy', modes: ['app'], area: 'idea', re: /["'`>]\s*(Oops|Uh oh|Whoops)\b/i, message: 'Cute error copy. Say what failed and what to do.' },
  { level: 'WARN', id: 'default-font', modes: SITE, area: 'type', re: /family=(Inter|Poppins|Montserrat|Roboto|Open\+Sans|Space\+Grotesk|Instrument\+Serif|Playfair\+Display|Plus\+Jakarta\+Sans|Outfit|Sora|Lato|Nunito|Raleway)\b|font-family\s*:\s*["']?(Inter|Poppins|Montserrat|Roboto|Space Grotesk|Instrument Serif|Playfair Display|Plus Jakarta Sans|Outfit|Sora)\b/, message: 'A default typeface.' },
  { level: 'WARN', id: 'alert', modes: ['app'], area: 'detail', re: /\bwindow\.alert\(|(?<![\w.])alert\(\s*["'`]/, message: 'window.alert for feedback. Show the message inline, next to what it is about.' },
  { level: 'WARN', id: 'z-index', modes: ['app'], area: 'detail', re: /z-index\s*:\s*\d{4,}|\bz-\[\d{4,}\]/, message: 'Arbitrary z-index. Use a named layer scale.' },
  { level: 'WARN', id: 'dead-link', modes: ['app'], area: 'detail', re: /href\s*=\s*["']#["']/, message: 'A link to "#". Point it somewhere real, or make it a button.' },
  { level: 'WARN', id: 'transition-all', modes: BOTH, area: 'motion', re: /transition\s*:\s*all\b|\btransition-all\b/, message: 'transition: all. Name the properties (transform, opacity).' },
  { level: 'WARN', id: 'ease-in', modes: BOTH, area: 'motion', re: /(?<![-\w])ease-in(?!-out)\b/, message: 'ease-in on UI feels sluggish. Use an ease-out for enters and exits.' },
  { level: 'WARN', id: 'scale-zero', modes: BOTH, area: 'motion', re: /scale\(\s*0\s*\)|\bscale-0\b/, message: 'Entering from scale(0). Start near 0.95 with opacity 0.' },
  { level: 'WARN', id: 'h-screen', modes: BOTH, area: 'composition', re: /\bh-screen\b|height\s*:\s*100vh/, message: '100vh jumps on mobile. Use 100svh or 100dvh.' },
  { level: 'WARN', id: 'bounce', modes: BOTH, area: 'motion', re: /animate-bounce\b/, message: 'Looping attention animation.' },
  { level: 'WARN', id: 'bounce', modes: BOTH, area: 'motion', re: /animate-(ping|pulse)\b/, unless: CONDITIONAL, unlessAbove: OPENS_CONDITIONAL, message: 'Looping attention animation.' },

  // Ported from Impeccable's detector. Impeccable reads computed styles in a browser; these read the source line, so
  // each is a WARN to confirm in the shots. Rules the site house rules already ban (shadow, gradient) run in app mode only.
  { level: 'WARN', id: 'side-tab', modes: BOTH, area: 'detail', re: /border-(left|right|inline-start|inline-end)(-width)?\s*:\s*([3-9]|[1-9]\d)(\.\d+)?px|\bborder-[lrse]-(4|8|\[([3-9]|[1-9]\d)px\])(?![-\w])/, message: 'A thick accent stripe on one side of a card. Remove it, or mark the state some other way.' },
  { level: 'WARN', id: 'border-accent-on-rounded', modes: BOTH, area: 'detail', re: /\bclass(Name)?\s*=\s*(?:\{\s*(?:[\w.]+\(\s*)?)?["'`](?=[^"'`]*\brounded(?!-none\b)(-\w+)?\b)(?=[^"'`]*\bborder-[tb]-(2|4|8|\[([2-9]|[1-9]\d)px\])(?![-\w]))[^"'`]+|^(?=.*border-radius\s*:\s*(?:0?\.\d*[1-9]|[1-9]))(?=.*border-(top|bottom)(-width)?\s*:\s*([2-9]|[1-9]\d)(\.\d+)?px).*/, message: 'A thick accent band on a rounded card; the band fights the corners. Drop the band or the radius.' },
  { level: 'WARN', id: 'bounce-easing', modes: BOTH, area: 'motion', re: /animation(-name|-timing-function)?\s*:[^;{}]*(bounce|elastic|wobble|jiggle|spring)|cubic-bezier\(\s*[-\d.]+\s*,\s*(?:-(?:0?\.(?:1\d*[1-9]|[2-9])|[1-9])[\d.]*|(?:1\.(?:1\d*[1-9]|[2-9])|[2-9]|1\d)[\d.]*)\s*,|cubic-bezier\(\s*[-\d.]+\s*,\s*[-\d.]+\s*,\s*[-\d.]+\s*,\s*(?:-(?:0?\.(?:1\d*[1-9]|[2-9])|[1-9])[\d.]*|(?:1\.(?:1\d*[1-9]|[2-9])|[2-9]|1\d)[\d.]*)\s*\)/i, message: 'Bounce or elastic motion, or an easing curve that overshoots. Real objects slow down smoothly; use an ease-out.' },
  { level: 'WARN', id: 'dark-glow', modes: ['app'], area: 'detail', re: /(box|text)-shadow\s*:\s*0(px)?\s+0(px)?\s+[1-9]\d*px(\s+\d+px)?\s+(?!#0{3}[0-9a-f]?\b|#0{6}(?:[0-9a-f]{2})?\b|#f{3}[0-9a-f]?\b|#f{6}(?:[0-9a-f]{2})?\b|black\b|white\b|gr[ae]y\b|silver\b|rgba?\(\s*0\s*[, ]\s*0\s*[, ]\s*0\b|rgba?\(\s*255\s*[, ]\s*255\s*[, ]\s*255\b|transparent\b|currentcolor\b)(#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|oklch\(|[a-z]+\b)|\bshadow-\[0(px)?_0(px)?_[1-9]\d*px(_\d+px)?_(?!#0{3}[0-9a-f]?\b|#0{6}(?:[0-9a-f]{2})?\b|#f{3}[0-9a-f]?\b|#f{6}(?:[0-9a-f]{2})?\b|black\b|white\b|gr[ae]y\b|silver\b|rgba?\(\s*0[,_ ]*0[,_ ]*0\b|rgba?\(\s*255[,_ ]*255[,_ ]*255\b|transparent\b|currentcolor\b)(#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|oklch\()|\bshadow-(?!black|white|gray|grey|slate|zinc|neutral|stone|none|inner|sm|md|lg|xl|2xl)[a-z]+-\d{2,3}(\/\d+)?\b/i, message: 'A coloured glow around an element. Use contrast or a surface step for emphasis.' },
  { level: 'WARN', id: 'radial-halo', modes: ['app'], area: 'colour', re: /radial-gradient\((?![^;]*[\s,(](?:1?\d|2[0-4])(?:\.\d+)?px\b)[^;]*(transparent|rgba?\([^)]*[,/]\s*0(\.0+)?\s*\)|#[0-9a-f]{6}00\b)/i, message: 'A coloured radial wash fading to transparent behind content. Use a flat surface.' },
  { level: 'WARN', id: 'marquee', modes: BOTH, area: 'motion', re: /<marquee\b|animation(-name)?\s*:[^;{}]*\b(marquee|ticker)\b|\banimate-(marquee|ticker)\b|@keyframes\s+(marquee|ticker)\b/i, message: 'Content that scrolls by itself. Show it still, or let the user scroll it.' },
  { level: 'WARN', id: 'blinking-cursor', modes: BOTH, area: 'motion', re: /@keyframes\s+[\w-]*(blink|caret)[\w-]*|animation(-name)?\s*:[^;{}]*\b[\w-]*(blink|caret)[\w-]*|\banimate-(blink|caret)\b|\btypewriter\b/i, message: 'A blinking cursor that imitates typing where no input exists. Show the text.' },
  { level: 'WARN', id: 'extreme-negative-tracking', modes: BOTH, area: 'type', re: /letter-spacing\s*:\s*-(0?\.(1\d*|[2-9]\d*|09\d*[1-9]\d*)|[1-9][\d.]*)em\b|\btracking-\[-(0?\.(1\d*|[2-9]\d*|09\d*[1-9]\d*)|[1-9][\d.]*)em\]/, message: 'Letter-spacing tighter than -0.09em; the letters touch. Tighten display type by eye, not past their shapes.' },
  { level: 'WARN', id: 'justified-text', modes: BOTH, area: 'type', re: /text-align\s*:\s*justify\b|\btext-justify\b/, message: 'Justified text. Without hyphenation it opens rivers of space; set it flush left.' },
  { level: 'WARN', id: 'repeating-stripes-gradient', modes: ['app'], area: 'detail', re: /repeating-(linear|radial|conic)-gradient\s*\(/i, message: 'Stripes from a repeating gradient as surface decoration. Leave the surface plain.' },
  { level: 'WARN', id: 'organic-clip-path', modes: BOTH, area: 'imagery', re: /clip-path\s*:\s*(polygon\((?:(?:[^,()]|\([^()]*\))*,){9,}|path\(\s*["'][^"']*[CSQTAcsqta])/, message: 'A clip-path that draws a blob, torn edge, or silhouette. Use a real image or a plain shape.' },
  { level: 'WARN', id: 'hard-offset-shadow', modes: ['app'], area: 'detail', re: /box-shadow\s*:\s*(?:-?(?:[4-9]|[1-9]\d+)(?:\.\d+)?px\s+-?[\d.]+(?:px)?(?![\w.])|-?[\d.]+(?:px)?\s+-?(?:[4-9]|[1-9]\d+)(?:\.\d+)?px)(?:\s+0(px)?(?![\w.])){0,2}(?=\s*(?:[,;#(]|[a-z]|$))|\bshadow-\[(?:-?(?:[4-9]|[1-9]\d+)(?:\.\d+)?px_-?[\d.]+(?:px)?|-?[\d.]+(?:px)?_-?(?:[4-9]|[1-9]\d+)(?:\.\d+)?px)_0(px)?_/i, message: 'A hard offset shadow with no blur. Keep it only if the design means a neobrutalist look.' },
  { level: 'WARN', id: 'theater-slop-phrase', modes: BOTH, area: 'idea', re: /\b(accessibility|accountability|agile|alignment|compliance|diversity|engagement|governance|growth|hiring|hygiene|innovation|inclusion|kindness|leadership|metrics|privacy|process|productivity|quality|safety|security|strategy|sustainability|transparency|trust|wellness)\s+theat(er|re)\b/i, message: 'Calling something "theater". Say plainly what it does or does not do.' },

  // From birep's "LLM UI Smells" gist (see NOTICE.md).
  { level: 'WARN', id: 'fake-telemetry', modes: BOTH, area: 'detail', re: /(?:\b(?:badge|pill|chip|status|indicator)\b|\banimate-(?:pulse|ping)\b|<Badge\b)[^\n]*?>\s*(?:[●•]\s*)?(?:active|live|verified|synced|online|connected|operational|secure|system ready|all systems operational)\s*</i, unless: anyOf(CONDITIONAL, NOT_A_STATUS), unlessAbove: anyOf(OPENS_CONDITIONAL, NOT_A_STATUS), message: 'A status badge with fixed text on a state that never changes. Show a badge only for an exceptional or in-flight state.' },
  { level: 'WARN', id: 'card-inception', modes: BOTH, area: 'composition', re: /^[^{}<+~;]*?\.(?:[\w-]+-)?(?:card|tile)(?![\w-])(?=[^{},;]*[{,])[^{},;+~<]*?[\s>]\.(?:[\w-]+-)?(?:card|tile)(?![\w-])|["'`](?=[^"'`]*\babsolute\b)(?=[^"'`]*(?<![\w-])-top-(?:[2-9]|1\d|\[))(?=[^"'`]*\brounded-full\b)(?=[^"'`]*(?<![\w-])(?:left|inset-x)-)[^"'`]+/, message: 'A card inside a card, or a pill tab on a card edge. Separate with space and type scale.' },
  { level: 'WARN', id: 'secondary-text', modes: ['app'], area: 'idea', re: /(?:^|\s)(?:description|hint|helperText|helpText|subtitle|sub-?label|caption)=\{?\s*["'`][^"'`]*[a-z]|\bclass(?:Name)?=["'](?:[^"']*[\s-])?(?:hint|help-text|helper-text|sub-?label|subtitle|caption)(?=[\s"'])[^"']*["'][^>]*>\s*[a-z]|<(?:Card|Form|Field)Description\b[^>]*>\s*[a-z]/i, unless: anyOf(CONDITIONAL, EMPTY_OR_ERROR), unlessAbove: anyOf(OPENS_CONDITIONAL, EMPTY_OR_ERROR), unlessTag: EMPTY_OR_ERROR, message: 'Secondary text beside a label or heading. Cut it unless the user cannot act without it.' },
  { level: 'WARN', id: 'text-separator', modes: ['app'], area: 'composition', re: /[\w})>]\s*(?:[·•]|&middot;|&bull;)\s*[\w{<$]/, unless: /<title\b|\bblock title\b|\bdocument\.title\b/i, message: 'Words joined by a separator character. Give each value its own element, with space between.' },
];

const hexColour = /#([0-9a-f]{6}|[0-9a-f]{3})\b/gi;

function hsl(hex) {
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s, l };
}

const between = (v, lo, hi) => v >= lo && v <= hi;

const colourOrToken = (test, tokens) => (line) => {
  const named = line.match(tokens);
  if (named) return named[0];
  return [...line.matchAll(hexColour)].map((m) => m[0]).find((hex) => test(hsl(hex.slice(1)))) ?? null;
};

// A colour is a ground only where it paints a background: a background declaration, a bg- class, or a custom
// or Sass variable named for a ground. Cream text on a dark page is not the look. A value ends at a comma that
// starts the next key of a JS style object, and runs on past a comma between CSS background layers.
const GROUND_SOURCES = /\bbackground(?:-?color)?["']?\s*:((?:[^;{},]|,(?!\s*["']?[\w$-]+["']?\s*:))*)|(?<![\w$-])(?:--|\$)([\w-]+)["']?\s*:((?:[^;{},]|,(?!\s*["']?[\w$-]+["']?\s*:))*)|\bbg-(?:\[[^\]]*\]|[\w-]+)/gi;
const GROUND_PROPERTY = /(?:^|-)(?:bg|background|surface|paper|ground)$/i;
const groundValues = (line) => [...line.matchAll(GROUND_SOURCES)]
  .map(([whole, declared, property, propertyValue]) => declared ?? (property ? (GROUND_PROPERTY.test(property) ? propertyValue : '') : whole))
  .join(' ');

const CREAM = ({ h, s, l }) => l >= 0.9 && l < 1 && s >= 0.15 && between(h, 30, 60);
const TERRACOTTA = ({ h, s, l }) => between(h, 5, 30) && between(s, 0.35, 0.7) && between(l, 0.35, 0.65);
const SAGE = ({ h, s, l }) => between(h, 75, 150) && between(s, 0.08, 0.35) && between(l, 0.4, 0.75);

// One finding per part, each at its first hit in the scan, and only when every part is present: any one of them is
// a reasonable brand choice, all three together are the look a generator picks when told to avoid violet.
export const SCAN_RULES = [
  {
    level: 'WARN', id: 'tasteful-ai-look', modes: BOTH, area: 'colour',
    message: 'Cream ground, editorial serif, and an earthy accent together: the default "tasteful" generated look. Pick the palette and type from the product, not the trend.',
    parts: {
      ground: (line) => colourOrToken(CREAM, /[-_](cream|oatmeal|parchment|ivory|linen)\b/i)(groundValues(line)),
      serif: (line) => line.match(/\b(?:Fraunces|Playfair|Cormorant|Newsreader|Gloock|(?:Instrument|DM|Source|Young)[\s+_]Serif|EB[\s+_]Garamond|Libre[\s+_](?:Caslon|Baskerville)|Crimson[\s+_](?:Pro|Text))\b/)?.[0] ?? null,
      accent: colourOrToken((c) => TERRACOTTA(c) || SAGE(c), /[-_](terracotta|clay|sienna|sage)\b|(?<![\w-])--(?:[\w-]*-)?rust\b|\b(?:bg|text|border|fill|stroke|ring|accent|decoration|outline)-rust\b/i),
    },
  },
];
