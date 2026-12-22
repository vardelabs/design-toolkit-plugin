import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { RULES, SCAN_RULES } from '../skills/design-audit/scripts/lib/lint-rules.mjs';
import { lint } from '../skills/design-audit/scripts/lint.mjs';

function lintFiles(files, mode = 'app') {
  const dir = mkdtempSync(join(tmpdir(), 'ui-smells-'));
  try {
    for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
    return lint([dir], { mode }).findings;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const ids = (findings) => findings.map((f) => f.id);

for (const mode of ['app', 'site']) {
  test(`fake-telemetry (${mode}) flags a fixed status badge`, () => {
    const found = lintFiles({
      'profile.jsx': [
        '<span className="badge badge-green">Active</span>',
        '<div class="status"><span class="dot animate-pulse"></span> LIVE </div>',
        '<Badge variant="outline">Verified</Badge>',
        '{showHelp && <Help />}',
        '<span className="badge">Online</span>',
      ].join('\n'),
    }, mode);
    assert.deepEqual(found.filter((f) => f.id === 'fake-telemetry').map((f) => f.line), [1, 2, 3, 5]);
  });

  test(`fake-telemetry (${mode}) passes a badge whose state can change`, () => {
    const found = lintFiles({
      'stream.jsx': [
        '{stream.isLive && (',
        '  <span className="badge"><span className="dot animate-ping" /> LIVE</span>',
        ')}',
        '<span className="badge">{connection.status}</span>',
        '<span v-if="synced" class="pill">Synced</span>',
        '<span class="badge">Disconnected</span>',
        '<button class="pill">Active</button>',
        '<tr><td>Image cache</td><td><span class="badge">Active</span></td></tr>',
      ].join('\n'),
    }, mode);
    assert.deepEqual(ids(found), []);
  });

  test(`card-inception (${mode}) flags a card inside a card and a pill tab on its edge`, () => {
    const found = lintFiles({
      'cards.css': '.card .card { padding: 8px; }\n.pricing-card > .feature-tile,\n.plan-card .plan-card { margin: 0; }\n',
      'plan.html': '<span class="absolute -top-3 left-6 rounded-full bg-black px-3 text-xs">Popular</span>\n',
    }, mode);
    const places = found.filter((f) => f.id === 'card-inception').map((f) => `${f.file.split('/').pop()}:${f.line}`);
    assert.deepEqual(places.sort(), ['cards.css:1', 'cards.css:2', 'cards.css:3', 'plan.html:1']);
  });

  test(`card-inception (${mode}) passes card parts, a card grid, and a count badge`, () => {
    const found = lintFiles({
      'cards.css': '.card .card-title { font-weight: 600; }\n.card-grid > .card { gap: 16px; }\n.card { padding: 16px; }\n.card + .card { margin-top: 8px; }\n.panel .card { gap: 8px; }\n.sys-card:hover .sys-panel { opacity: 1; }\n',
      'notes.html': '<li>Blur is off on .book-card and .card at 768px, as planned.</li>\n',
      'nav.html': '<span class="absolute -top-1 -right-1 rounded-full bg-red-600 text-xs">3</span>\n<span class="absolute -top-2 -right-2 rounded-full bg-red-600">12</span>\n',
    }, mode);
    assert.deepEqual(ids(found).filter((id) => id === 'card-inception'), []);
  });

  test(`tasteful-ai-look (${mode}) flags cream, an editorial serif and terracotta together`, () => {
    const found = lintFiles({
      'tokens.css': ':root {\n  --ground: #fbf9f5;\n  --accent: #c15f3c;\n}\n',
      'fonts.css': 'h1 { font-family: "Fraunces", serif; }\n',
    }, mode).filter((f) => f.id === 'tasteful-ai-look');
    assert.deepEqual(found.map((f) => f.match).sort(), ['#c15f3c', '#fbf9f5', 'Fraunces']);
  });

  test(`tasteful-ai-look (${mode}) reads sage and named tokens as the accent`, () => {
    const found = lintFiles({ 'tokens.css': '.page { background: var(--color-oatmeal); color: #9caf88; font-family: "Playfair Display"; }\n' }, mode);
    assert.equal(found.filter((f) => f.id === 'tasteful-ai-look').length, 3);
  });

  test(`tasteful-ai-look (${mode}) passes parts named only in comments and code samples`, () => {
    const found = lintFiles({
      'notes.css': '/* avoid #fbf9f5, Fraunces and #c15f3c */\n// #fbf9f5 Fraunces #c15f3c\n',
      'docs.jsx': '<pre><code>\n:root { --ground: #fbf9f5; --accent: #c15f3c; font-family: "Fraunces"; }\n</code></pre>\n',
    }, mode);
    assert.deepEqual(ids(found).filter((id) => id === 'tasteful-ai-look'), []);
  });

  test(`tasteful-ai-look (${mode}) passes when one part is missing`, () => {
    const found = lintFiles({
      'tokens.css': ':root {\n  --ground: #fbf9f5;\n  --accent: #c15f3c;\n}\n',
      'fonts.css': 'h1 { font-family: "Inter", sans-serif; }\n',
    }, mode);
    assert.deepEqual(ids(found).filter((id) => id === 'tasteful-ai-look'), []);
  });

  test(`tasteful-ai-look (${mode}) passes a bright orange or a neutral ground beside the other parts`, () => {
    const brightOrange = lintFiles({ 'tokens.css': ':root {\n  --ground: #fbf9f5;\n  --cta: #ea580c;\n  --display: "Fraunces";\n}\n' }, mode);
    const neutralGround = lintFiles({ 'tokens.css': ':root {\n  --ground: #fafaf9;\n  --accent: #c15f3c;\n  --display: "Fraunces";\n}\n' }, mode);
    const found = [...brightOrange, ...neutralGround];
    assert.deepEqual(ids(found).filter((id) => id === 'tasteful-ai-look'), []);
  });
}

const SERIF_AND_SAGE = { 'type.css': 'h1 { font-family: "Fraunces", serif; }\n.accent { color: #9caf88; }\n' };
const lookParts = (files) => lintFiles({ ...SERIF_AND_SAGE, ...files }).filter((f) => f.id === 'tasteful-ai-look');

test('a conditional block that closes above an element no longer exempts it', () => {
  const found = lintFiles({
    'row.jsx': [
      '{loading && (',
      ')}',
      '<span className="animate-pulse" />',
      '{online && (',
      ')}',
      '<span className="badge">Active</span>',
    ].join('\n'),
  });
  assert.deepEqual(found.filter((f) => ['bounce', 'fake-telemetry'].includes(f.id)).map((f) => `${f.id}:${f.line}`), ['bounce:3', 'fake-telemetry:6']);
});

test('a closing tag above releases only the block it closes', () => {
  const stillOpen = [
    '<div v-if="loading"><span>\n</span>\n<span class="animate-pulse" />\n',
    '<button><span>\n</span>\n<span className="badge">Active</span>\n',
    '{loading && (\n</p>\n<span className="animate-pulse" />\n',
  ];
  for (const text of stillOpen) {
    const found = lintFiles({ 'row.vue': text });
    assert.deepEqual(ids(found).filter((id) => ['bounce', 'fake-telemetry'].includes(id)), [], text);
  }
  const closed = lintFiles({ 'row.vue': '<div v-if="loading"><span>\n</span></div>\n<span class="animate-pulse" />\n{#if busy}\n{/if}\n<span class="animate-ping" />\n' });
  assert.deepEqual(closed.filter((f) => f.id === 'bounce').map((f) => f.line), [3, 6]);
  const voidChild = lintFiles({ 'row.vue': '<div v-if="loading"><img src="a.png">\n</div>\n<span class="animate-pulse" />\n' });
  assert.deepEqual(voidChild.filter((f) => f.id === 'bounce').map((f) => f.line), [3]);
});

test('fake-telemetry counts a link or button above only while it is open', () => {
  const closedAbove = lintFiles({ 'nav.jsx': '<a href="/">Home</a>\n<span className="badge">Active</span>\n' });
  const openAbove = lintFiles({ 'nav.jsx': '<a href="/status">\n<span className="badge">Active</span>\n</a>\n' });
  assert.deepEqual(closedAbove.filter((f) => f.id === 'fake-telemetry').map((f) => f.line), [2]);
  assert.deepEqual(ids(openAbove).filter((id) => id === 'fake-telemetry'), []);
  const openWithChild = lintFiles({ 'nav.jsx': '<button><Icon />\n<span className="badge">Active</span>\n</button>\n<a href="/"><b>Home</b>\n<span className="badge">Online</span>\n</a>\n' });
  assert.deepEqual(ids(openWithChild).filter((id) => id === 'fake-telemetry'), []);
});

test('tasteful-ai-look reads a cream ground only from a background', () => {
  assert.deepEqual(lookParts({ 'dark.css': 'body { background: #1c1917; color: #fbf9f5; }\n:root { --cream: #fbf9f5; }\n' }), []);
  const jsxStyles = [
    "<main style={{ backgroundColor: '#111', color: '#fbf9f5' }}>\n",
    "<main style={{ background: theme.dark, color: '#fbf9f5' }}>\n",
    "const vars = { '--page-bg': '#111', 'color': '#fbf9f5' };\n",
  ];
  for (const text of jsxStyles) assert.deepEqual(lookParts({ 'dark.jsx': text }), [], text);
  const asBackground = [
    '.page { background-color: #fbf9f5; }\n',
    ':root { --page-bg: #fbf9f5; }\n',
    ':root { --surface: #fbf9f5; }\n',
    '<main class="bg-cream">\n',
    ':root { --cream: #fbf9f5; }\nbody { background: var(--cream); }\n',
    '$page-bg: #fbf9f5;\n',
    '.hero { background: url(a.png), #fbf9f5; }\n',
    "<main style={{ backgroundColor: '#fbf9f5' }}>\n",
    '<main style={{ "background": "#fbf9f5" }}>\n',
    "<main style={{ 'backgroundColor': '#fbf9f5' }}>\n",
  ];
  for (const text of asBackground) assert.equal(lookParts({ 'ground.css': text }).length, 3, text);
});

test('tasteful-ai-look skips block-comment inner lines and trailing comments', () => {
  const ground = { 'ground.css': ':root { --ground: #fbf9f5; }\n' };
  const serifInBlock = lintFiles({ ...ground, 'type.css': '/*\n  Fraunces was the old display face\n*/\nh1 { font-family: Inter; }\n.accent { color: #9caf88; }\n' });
  const accentTrailing = lintFiles({ ...ground, 'type.css': 'h1 { font-family: "Fraunces"; }\n.accent { color: #333; } /* not #9caf88 */\na { color: #333; } // was #c15f3c\n' });
  assert.deepEqual(ids([...serifInBlock, ...accentTrailing]).filter((id) => id === 'tasteful-ai-look'), []);
  const afterBlock = lintFiles({ ...ground, 'type.css': '/* display face */ h1 { font-family: "Fraunces"; }\n.accent { color: #9caf88; } // brand\na { background: url(https://example.com/x.png); }\n' });
  assert.equal(afterBlock.filter((f) => f.id === 'tasteful-ai-look').length, 3);
  for (const quoted of ['<input accept="audio/*, image/*" />', "const glob = 'src/ /*.css';", 'const re = "a //b";']) {
    const found = lintFiles({ ...ground, 'form.jsx': `${quoted}\n<h1 style={{ fontFamily: "Fraunces" }} className="text-[#9caf88]">Hi</h1>\n` });
    assert.equal(found.filter((f) => f.id === 'tasteful-ai-look').length, 3, quoted);
  }
  const slashesInBlock = lintFiles({ ...ground, 'type.css': '/* see a // b */ h1 { font-family: "Fraunces"; }\n.accent { color: #9caf88; }\n' });
  assert.equal(slashesInBlock.filter((f) => f.id === 'tasteful-ai-look').length, 3);
  const globInString = lintFiles({ ...ground, 'form.jsx': '<input accept="image/*" />\n<h1 style={{ fontFamily: "Fraunces" }} className="text-[#9caf88]">Hi</h1>\n' });
  assert.equal(globInString.filter((f) => f.id === 'tasteful-ai-look').length, 3);
});

test('tasteful-ai-look cuts a comment glued to a value and keeps URLs whole', () => {
  const look = (files) => lintFiles(files).filter((f) => f.id === 'tasteful-ai-look');
  const serif = { 'ground.css': ':root { --ground: #fbf9f5; }\nh1 { font-family: "Fraunces"; }\n' };
  for (const glued of ['a { background: url(x.png); } // #9caf88\n', 'a { background: url("x.png"); } // #9caf88\n', '.accent { color: #333/* old #9caf88 */; }\n', 'const accent = "#333";// #9caf88\n', 'const x = fn(// #9caf88\n',
    'const x = "url(foo"; // #9caf88\n', "const x = 'a url(foo' + `url(b`; // #9caf88\n"]) {
    assert.deepEqual(look({ ...serif, 'accent.css': glued }), [], glued);
  }
  const accent = '.accent { color: #9caf88; }\n';
  for (const url of ['a { background: url(https://example.com/x.png); }', 'a { background: url(//cdn.example.com/x.png); }',
    'a { background: url(file:///x.png); }', 'a { background: url(https://example.com//x.png); }',
    'a { background: url( https://example.com//x.png ); }', 'const a = "url("; const b = url(https://example.com//x.png);',
    'const re = /\\//;', 'const kinds = [image/*];']) {
    assert.equal(look({ ...serif, 'kept.css': `${url} ${accent}` }).length, 3, url);
  }
});

test('tasteful-ai-look keeps reading after a glob or a regex class with no comment end on its line', () => {
  const serif = { 'ground.css': ':root { --ground: #fbf9f5; }\nh1 { font-family: "Fraunces"; }\n' };
  const accent = '.accent { color: #9caf88; }\n';
  const cases = {
    'fence.mdx': '```sh\nrm -rf dist/*\n```\n<p style={{ color: "#9caf88" }}>Hi</p>\n',
    'prose.mdx': 'Delete dist/* first.\n<p style={{ color: "#9caf88" }}>Hi</p>\n',
    'code.html': `<p><code>src/*</code> matches</p>\n<style>${accent}</style>\n`,
    'class.js': `const re = /[/*]/;\nconst css = \`${accent}\`;\n`,
  };
  for (const [name, text] of Object.entries(cases)) {
    assert.equal(lintFiles({ ...serif, [name]: text }).filter((f) => f.id === 'tasteful-ai-look').length, 3, name);
  }
});

test('tasteful-ai-look reads rust only as a colour token, never a language class', () => {
  const type = { 'type.css': 'h1 { font-family: "Fraunces"; }\n' };
  const ground = { 'ground.css': ':root { --ground: #fbf9f5; }\n' };
  assert.deepEqual(lintFiles({ ...type, ...ground, 'code.css': 'pre.language-rust { padding: 8px; }\n' }).filter((f) => f.id === 'tasteful-ai-look'), []);
  for (const token of [':root { --color-rust: #b7410e; }\n', '<a class="text-rust">\n']) {
    assert.equal(lintFiles({ ...type, ...ground, 'accent.css': token }).filter((f) => f.id === 'tasteful-ai-look').length, 3, token);
  }
});

test('bounce passes a pulse that shows only while something is in flight, and nothing else', () => {
  const found = lintFiles({
    'row.jsx': [
      '<div className="animate-pulse">',
      '{saving && <span className="h-2 w-2 rounded-full animate-pulse" />}',
      '{visible && <div className="animate-bounce" />}',
      '{showHelp && <Help />}',
      '<span className="animate-ping" />',
    ].join('\n'),
  });
  assert.deepEqual(found.filter((f) => f.id === 'bounce').map((f) => f.line), [1, 3, 5]);
});

// Backtracking regexes stall the audit on one long line, so each new rule must stay linear on near misses.
test('every new rule answers fast on long near-miss lines', () => {
  const near = [
    `<span class="${'badge '.repeat(400)}">${'x'.repeat(2000)}`,
    `${'.card '.repeat(400)}`,
    `"${'absolute -top-2 rounded-full '.repeat(200)}`,
    `${'.panel-card .x '.repeat(300)}`,
  ];
  const nearPalette = [
    `${'-'.repeat(2000)}`,
    `${'--x-'.repeat(500)}`,
    `${'background:'.repeat(180)}`,
    `${'bg-['.repeat(500)}`,
    `${'<a '.repeat(600)}`,
    `)${' '.repeat(20000)}x`,
    `${'"a'.repeat(1000)}`,
    `${', a'.repeat(700)}`,
    `${'background: x, '.repeat(150)}`,
  ];
  // Backtracking is the same on every run, so the fastest of three filters out a loaded host and keeps a real stall.
  const timed = (name, check, line) => {
    const runs = [0, 1, 2].map(() => {
      const started = process.hrtime.bigint();
      check(line);
      return Number(process.hrtime.bigint() - started) / 1e6;
    });
    const ms = Math.min(...runs);
    assert.ok(ms < 50, `${name} took ${ms.toFixed(1)} ms on: ${line.slice(0, 60)}`);
  };
  for (const rule of RULES.filter((r) => ['fake-telemetry', 'card-inception', 'bounce'].includes(r.id))) {
    for (const line of [...near, ...nearPalette]) {
      timed(rule.id, (text) => rule.re.test(text), line);
      if (rule.unlessAbove) timed(`${rule.id} above`, (text) => rule.unlessAbove.test(text), line);
    }
  }
  // Padding past the long-line guard keeps the line rules off, so this times only the block tracking above.
  for (const line of [...near, ...nearPalette].map((text) => text.padEnd(2001))) {
    timed('open blocks above', (text) => lintFiles({ 'long.jsx': `${text}\n${text}\n<span class="animate-pulse" />\n` }), line);
  }
  const commented = '/* x */ '.repeat(5000);
  timed('comment stripping', (text) => lintFiles({ 'min.css': `${text}\n` }), commented);
  timed('glued comment openers with no end', (text) => lintFiles({ 'min.css': `${text}\n` }), 'a/*'.repeat(5000));
  for (const quotes of ['"\\'.repeat(20000), "'\\".repeat(20000), '"\\"'.repeat(14000)]) {
    timed('string skipping', (text) => lintFiles({ 'min.js': `${text}\n` }), quotes);
  }
  for (const [part, find] of Object.entries(SCAN_RULES.find((r) => r.id === 'tasteful-ai-look').parts)) {
    for (const line of [...near, ...nearPalette]) timed(`tasteful-ai-look ${part}`, find, line);
  }
});
