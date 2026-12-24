#!/usr/bin/env node
// Static scan of source files for generated-page tells. It catches what a render cannot show, such as copy
// habits and motion values, and it points at the file and line. Adapted from taste-skill (see UPSTREAM).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { RULES, SCAN_RULES } from './lib/lint-rules.mjs';

const EXT = new Set(['.html', '.htm', '.css', '.scss', '.less', '.js', '.jsx', '.ts', '.tsx', '.vue', '.svelte', '.astro', '.mdx']);
const SKIP = new Set(['node_modules', '.git', '.next', '.nuxt', '.svelte-kit', 'dist', 'build', 'out', '.vercel', 'coverage', '.turbo', 'vendor']);
const MAX_BYTES = 4_000_000;
const TABLE_OR_FIELD = /(^|[\s,>+~(])(table|thead|tbody|tfoot|tr|td|th|input|textarea|select|fieldset)\b/i;
const COMMENT_LINE = /^\s*(\/\/|\/\*|\*|import |@import|<!--)/;
const COMMENT_ONLY = /^\s*(\/\/|\/\*|\*|<!--)/;

// A root is named by its folder (src), unless two roots share that name; then by its path from the cwd.
function rootLabels(roots) {
  const names = roots.map((r) => basename(resolve(r)));
  return roots.map((r, i) => (names.indexOf(names[i]) === names.lastIndexOf(names[i]) ? names[i] : relative(process.cwd(), resolve(r)) || names[i]));
}

function sourceFiles(roots) {
  const files = [];
  const skipped = [];
  const labels = rootLabels(roots);
  let root = '', label = '';
  const walk = (path) => {
    const stat = statSync(path, { throwIfNoEntry: false });
    if (!stat) throw new Error(`not found: ${path}`);
    if (stat.isDirectory()) {
      for (const name of readdirSync(path)) if (!SKIP.has(name) && !name.startsWith('.')) walk(join(path, name));
    } else if (EXT.has(extname(path)) && !/\.min\.|\.d\.ts$/.test(basename(path))) {
      (stat.size < MAX_BYTES ? files : skipped).push({ path, root, label });
    }
  };
  roots.forEach((r, i) => {
    root = resolve(r);
    label = labels[i];
    walk(root);
  });
  return { files, skipped };
}

// Real code may be monospace; real tables, form fields and interface fragments keep their lines; a
// screen-reader helper is not a rule; copy rules ignore comments and imports. A gradient sweeping across a
// loading label ("Thinking", a skeleton row) is a progress signal that the chat apps share, not a tell.
const LOADING = /shimmer|skeleton|loading|thinking|pending/i;
function exempt(rule, ctx) {
  if (rule.id === 'gradient-text' || rule.id === 'gradient') return LOADING.test(ctx.selector + ctx.line);
  if (rule.id === 'mono') return ctx.codeLine || /(^|[\s,>+~(])(pre|code|kbd|samp)\b|code/i.test(ctx.selector);
  if (rule.id === 'hairline' || rule.id === 'outlined-box') {
    if (TABLE_OR_FIELD.test(ctx.selector) || ctx.inUi) return true;
    return rule.id === 'hairline' && /sr-only|visually-hidden|clip(-path)?\s*:|outline/i.test(ctx.line + ctx.selector);
  }
  if (rule.id === 'shadow') return ctx.inUi;
  if (COPY_RULES.has(rule.id) || rule.id === 'cta-copy' || rule.id === 'emoji' || rule.id === 'oops-copy') return COMMENT_LINE.test(ctx.line);
  if (rule.id === 'secondary-text' || rule.id === 'text-separator') return COMMENT_LINE.test(ctx.line);
  return false;
}

// In script, copy is only what reaches the screen: string literals and JSX text, never an identifier such
// as robust or leverage().
const SCRIPT = new Set(['.js', '.jsx', '.ts', '.tsx']);
const COPY_RULES = new Set(['copy', 'theater-slop-phrase']);
const shownText = (line) => [...line.matchAll(/(["'`])((?:\\.|(?!\1).)*)\1|>([^<>{}]+)</g)].map((m) => m[2] ?? m[3]).join(' ');

// An expression in a template literal is data, whatever braces it nests.
function dropInterpolations(text) {
  let kept = '';
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    if (depth === 0 && text.startsWith('${', i)) { depth = 1; i++; }
    else if (depth === 0) kept += text[i];
    else if (text[i] === '{') depth++;
    else if (text[i] === '}') depth--;
  }
  return kept;
}

// A slot's text can start on a later line, so its first word joins the tag that ends this one.
function slotText({ code, textBelow }) {
  const text = dropInterpolations(code.trimEnd());
  const wraps = text.endsWith('>') && !text.endsWith('=>');
  return wraps ? text + (textBelow().match(/^\s*([a-z]\w*)/i)?.[1] ?? '') : text;
}

function textFor(rule, ctx, script) {
  if (rule.id === 'secondary-text') return slotText(ctx);
  if (rule.id === 'text-separator') return ctx.code;
  return script && COPY_RULES.has(rule.id) ? shownText(ctx.line) : ctx.line;
}

function lineFindings(ctx, rules, script) {
  const findings = [];
  for (const rule of rules) {
    if (exempt(rule, ctx) || rule.unless?.test(ctx.line) || rule.unlessAbove?.test(ctx.above) || rule.unlessTag?.test(ctx.tag)) continue;
    const m = textFor(rule, ctx, script).match(rule.re);
    if (m) findings.push({ level: rule.level, id: rule.id, area: rule.area, match: m[0].trim().slice(0, 70), message: rule.message });
  }
  return findings;
}

function recordFirstHits(line, where, scanRules, hits) {
  for (const rule of scanRules) {
    for (const [part, find] of Object.entries(rule.parts)) {
      const key = `${rule.id}/${part}`;
      const match = hits.has(key) ? null : find(line);
      if (match) hits.set(key, { ...where, match });
    }
  }
}

const QUOTE_SLASH_OR_URL = /["'`/]|url\(\s*(?=[^\s"'])/gi;

// The index just past the quote that closes the string opening at `start`, or -1 when the line never closes it.
function stringEnd(line, start) {
  for (let i = start + 1; i < line.length; i++) {
    if (line[i] === '\\') i++;
    else if (line[i] === line[start]) return i + 1;
  }
  return -1;
}

// A media type such as an unquoted `image/*` ends in this word, so its `/*` stays code.
const MEDIA_TYPE_BEFORE = /(?:^|[^\w-])(?:application|audio|font|image|model|text|video)$/;

// A marker counts after any character outside a string, so a comment glued to a value is cut. The exceptions keep
// code whole: `//` after `:` or in an unquoted `url(...)` (`url(//cdn.x.com/a.png)`), either marker after `\` (a regex
// literal), and `/*` after a media type. A glued `/*` opens a comment only when a `*/` closes it on the same line,
// since a glob such as `dist/*` would otherwise hide the rest of the file. `lastClose` is read once per line and
// the look-behind reads at most 12 characters, so the pass stays linear.
function markerAt(line, i, lastClose, inUrl) {
  if (line[i] !== '/' || (line[i + 1] !== '*' && line[i + 1] !== '/')) return '';
  const before = line[i - 1] ?? ' ';
  if (before === '\\') return '';
  if (line[i + 1] === '/') return before === ':' || inUrl ? '' : '//';
  if (MEDIA_TYPE_BEFORE.test(line.slice(Math.max(0, i - 12), i))) return '';
  return /[\s;{}(,>]/.test(before) || lastClose > i + 1 ? '/*' : '';
}

// One pass with no backtracking: a marker inside a string stays text, and a quote with no partner on the line stops
// opening strings, so a run of escaped quotes stays linear.
function stripComments(line, inBlock) {
  let at = 0;
  if (inBlock) {
    const end = line.indexOf('*/');
    if (end < 0) return { code: '', inBlock: true };
    at = end + 2;
  }
  let code = '';
  const unclosed = new Set();
  const lastClose = line.lastIndexOf('*/');
  let urlEnd = 0;
  QUOTE_SLASH_OR_URL.lastIndex = at;
  for (let found = QUOTE_SLASH_OR_URL.exec(line); found; found = QUOTE_SLASH_OR_URL.exec(line)) {
    const i = found.index;
    if (found[0].length > 1) {
      if (i < urlEnd) continue;
      const close = line.indexOf(')', i);
      urlEnd = close < 0 ? line.length : close;
      continue;
    }
    if (found[0] !== '/') {
      const end = unclosed.has(found[0]) ? -1 : stringEnd(line, i);
      if (end < 0) unclosed.add(found[0]);
      else QUOTE_SLASH_OR_URL.lastIndex = end;
      continue;
    }
    const marker = markerAt(line, i, lastClose, i < urlEnd);
    if (marker === '//') return { code: code + line.slice(at, i), inBlock: false };
    if (marker !== '/*') continue;
    code += line.slice(at, i);
    const end = line.indexOf('*/', i + 2);
    if (end < 0) return { code, inBlock: true };
    at = end + 2;
    QUOTE_SLASH_OR_URL.lastIndex = at;
  }
  return { code: code + line.slice(at), inBlock: false };
}

// Blanks each closed HTML comment and keeps its line breaks, so line numbers hold. An opener that never closes is text.
function blankHtmlComments(source) {
  let kept = '';
  let at = 0;
  for (;;) {
    const open = source.indexOf('<!--', at);
    const close = open < 0 ? -1 : source.indexOf('-->', open + 4);
    if (close < 0) return kept + source.slice(at);
    kept += source.slice(at, open) + source.slice(open, close).replace(/[^\r\n]/g, '');
    at = close + 3;
  }
}

// Tags, parentheses and Svelte `{#if}` blocks that a line opens or closes and does not balance itself.
const BLOCK_TOKEN = /<(\/?)([A-Za-z][\w.:-]*)([^<>]*)|\{([#/])if\b|[()]/g;
const VOID_TAG = /^(?:area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/i;

function blockToken([token, slash, tag, attrs, svelte]) {
  if (svelte) return { kind: 'if', closing: svelte === '/' };
  if (!tag) return { kind: '(', closing: token === ')' };
  if (attrs.trimEnd().endsWith('/') || VOID_TAG.test(tag)) return null;
  return { kind: tag.toLowerCase(), closing: slash === '/' };
}

function blockTokens(line) {
  const opens = [];
  const closes = [];
  let seen = false;
  for (const match of line.matchAll(BLOCK_TOKEN)) {
    seen = true;
    const token = blockToken(match);
    if (!token) continue;
    if (!token.closing) opens.push(token.kind);
    else if (opens.at(-1) === token.kind) opens.pop();
    else closes.push(token.kind);
  }
  return { opens, closes, seen };
}

// Newest line first, each close a later line makes ends the innermost matching block a line above left open. A line
// whose tags and blocks all closed, on that line or below it, governs nothing below it.
function openLinesAbove(lines) {
  let pending = [];
  const open = [];
  for (const line of [...lines].reverse()) {
    const { opens, closes, seen } = blockTokens(line);
    while (opens.length && pending[0] === opens.at(-1)) {
      opens.pop();
      pending.shift();
    }
    pending = [...closes, ...pending];
    if (!seen || opens.length) open.unshift(line);
  }
  return open.join('\n');
}

// The tag still open at the end of this line, from its `<` on, or '' when none is. A `>` in an arrow or a prop's `{}` closes nothing.
// The cap keeps a tag that never closes from making a long file slow.
const MAX_TAG_CHARS = 2000;
function openTag(tag, code) {
  const text = `${tag} ${code}`.replaceAll('=>', '  ').replace(/\{[^{}]*\}/g, '{}');
  const start = text.lastIndexOf('<');
  return start >= 0 && /^<[A-Za-z]/.test(text.slice(start)) && !text.includes('>', start) ? text.slice(start, start + MAX_TAG_CHARS) : '';
}

const MAX_BLANK_LINES = 20;

// Paths read from the folder that was scanned (src/app.css), whatever directory the audit ran from.
function scanFile({ path, root, label }, rules, scanRules, hits) {
  const file = (path === root ? basename(path) : join(label, relative(root, path))).split('\\').join('/');
  const script = SCRIPT.has(extname(path));
  const findings = [];
  let inCode = false, inComment = false, selector = '', pending = '', tag = '';
  const above = [];
  const source = readFileSync(path, 'utf8');
  // In a script `<!--` is only ever text in a string.
  const shown = (script ? source : blankHtmlComments(source)).split(/\r?\n/);
  source.split(/\r?\n/).forEach((line, i) => {
    const linesAbove = openLinesAbove(above);
    above.push(line);
    if (above.length > 2) above.shift();
    if (line.includes('{')) { selector = pending + line.slice(0, line.indexOf('{')); pending = ''; }
    else if (!line.includes('}')) pending = `${pending} ${line}`.slice(-300);
    const inUi = /data-ui/.test(selector) || /data-ui/.test(line);
    if (line.includes('}') && !line.includes('{')) { selector = ''; pending = ''; }
    if (/<(pre|code)\b/i.test(line)) inCode = true;
    const codeLine = inCode || /<(pre|code|kbd|samp)\b/i.test(line);
    if (/<\/(pre|code)>/i.test(line)) inCode = false;
    const stripped = stripComments(shown[i], inComment);
    inComment = stripped.inBlock;
    const tagAbove = tag;
    tag = openTag(tag, stripped.code);
    // Minified or data lines say nothing about a design choice; a marked line was kept on purpose.
    if (line.length > 2000 || /design-audit-ignore|taste-skill-ignore/.test(line)) return;
    const ctx = { line, code: stripped.code, textBelow: () => shown.slice(i + 1, i + 1 + MAX_BLANK_LINES).find((below) => below.trim()) ?? '', above: linesAbove, tag: tagAbove, selector, inUi, codeLine };
    for (const f of lineFindings(ctx, rules, script)) findings.push({ ...f, file, line: i + 1 });
    if (!codeLine && !COMMENT_ONLY.test(stripped.code)) recordFirstHits(stripped.code, { file, line: i + 1 }, scanRules, hits);
  });
  return findings;
}

function scanFindings(scanRules, hits) {
  return scanRules.flatMap((rule) => {
    const parts = Object.keys(rule.parts).map((part) => hits.get(`${rule.id}/${part}`));
    if (!parts.every(Boolean)) return [];
    return parts.map(({ file, line, match }) => ({ level: rule.level, id: rule.id, area: rule.area, file, line, match, message: rule.message }));
  });
}

export function lint(roots, { mode = 'app' } = {}) {
  const rules = RULES.filter((r) => r.modes.includes(mode));
  const scanRules = SCAN_RULES.filter((r) => r.modes.includes(mode));
  const { files, skipped } = sourceFiles(roots);
  const hits = new Map();
  const findings = files.flatMap((f) => scanFile(f, rules, scanRules, hits));
  return { mode, files: files.length, skipped: skipped.map((f) => f.path), findings: [...findings, ...scanFindings(scanRules, hits)] };
}

function main(argv) {
  const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: { mode: { type: 'string', default: 'app' }, json: { type: 'boolean', default: false } } });
  if (!['app', 'site'].includes(values.mode)) throw new Error(`--mode "${values.mode}": use app or site`);
  const report = lint(positionals.length ? positionals : ['.'], { mode: values.mode });
  if (values.json) console.log(JSON.stringify(report, null, 2));
  else {
    console.log(`DESIGN LINT (${report.mode})  ${report.files} file(s)`);
    for (const f of report.findings) console.log(`${f.level} [${f.id}] ${f.file}:${f.line}  ${f.match}\n  ${f.message}`);
    if (report.skipped.length) console.log(`Skipped (over 4 MB, check by hand): ${report.skipped.join(', ')}`);
  }
  return report.findings.some((f) => f.level === 'FAIL') ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    console.error(`lint: ${err.message}`);
    process.exitCode = 2;
  }
}
