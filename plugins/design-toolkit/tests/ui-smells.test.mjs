import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { RULES } from '../skills/design-audit/scripts/lib/lint-rules.mjs';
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
  for (const rule of RULES.filter((r) => ['fake-telemetry', 'card-inception'].includes(r.id))) {
    for (const line of near) {
      const started = process.hrtime.bigint();
      rule.re.test(line);
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      assert.ok(ms < 50, `${rule.id} took ${ms.toFixed(1)} ms on: ${line.slice(0, 60)}`);
    }
  }
});
