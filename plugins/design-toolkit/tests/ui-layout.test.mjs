import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { RULES } from '../skills/design-audit/scripts/lib/lint-rules.mjs';
import { lint } from '../skills/design-audit/scripts/lint.mjs';

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), '..');
const skill = readFileSync(join(PLUGIN, 'skills', 'ui-layout', 'SKILL.md'), 'utf8');
const { hooks } = JSON.parse(readFileSync(join(PLUGIN, 'hooks', 'hooks.json'), 'utf8'));

function inTempDir(run) {
  const dir = mkdtempSync(join(tmpdir(), 'ui-layout-'));
  try {
    return run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const flaggedLines = (id, name, lines, mode = 'app') => inTempDir((dir) => {
  writeFileSync(join(dir, name), lines.join('\n'));
  return lint([dir], { mode }).findings.filter((f) => f.id === id).map((f) => f.line);
});

// Runs every command hooks.json wires for this event, through a shell, as Claude Code does.
function fire(dir, payload) {
  const subject = payload.tool_name ?? payload.source;
  return hooks[payload.hook_event_name]
    .filter(({ matcher }) => new RegExp(matcher).test(subject))
    .flatMap((entry) => entry.hooks)
    .map(({ command }) => execFileSync('sh', ['-c', command], {
      input: JSON.stringify(payload), encoding: 'utf8',
      env: { ...process.env, TMPDIR: dir, CLAUDE_PLUGIN_ROOT: PLUGIN },
    }))
    .join('');
}

const edit = (file, text, extra = {}) => ({
  hook_event_name: 'PostToolUse', session_id: 's1', tool_name: 'Edit', tool_input: { file_path: file, new_string: text }, ...extra,
});

test('ui-layout loads under its own name, and each linter rule it names exists', () => {
  assert.match(skill.split('\n---\n')[0], /^name: ui-layout$/m);
  const ids = new Set(RULES.map((rule) => rule.id));
  for (const id of ['secondary-text', 'text-separator', 'card-inception']) assert.ok(skill.includes(`\`${id}\``) && ids.has(id), id);
});

test('secondary-text flags literal text under a label or heading', () => {
  assert.deepEqual(flaggedLines('secondary-text', 'form.jsx', [
    '<Field label="Retry limit" description="How many times we retry" />',
    '<TextField helperText={"Shown on your profile"} />',
    '<p className="text-sm hint">Pick a name you like</p>',
    '<p className="hint">',
    '  This text wraps onto its own line.',
    '</p>',
    '<CardDescription>Manage your settings</CardDescription>',
    '<Field label="Limit" description="Enter the error threshold" />',
    '<EmptyState',
    '  icon={box}',
    '/>',
    '<Field',
    '  description="How many times we retry"',
    '/>',
    '<p className="caption">More information</p>',
    '<CardDescription>',
    '  Manage your settings',
    '</CardDescription>',
    '<Card description={`Owned by ${name}`} />',
    '<CardDescription>',
    '',
    '  Manage your settings',
    '</CardDescription>',
  ]), [1, 2, 3, 4, 7, 8, 13, 15, 16, 19, 20]);
});

test('secondary-text passes data, empty states, errors, conditional text, and site mode', () => {
  const lines = [
    '<Field label="Retry limit" />',
    '<Card description={project.summary} />',
    '<Card description={`${project.summary}`} />',
    '<Card description={`${format({ name })}`} />',
    '<CardDescription>',
    '  {project.summary}',
    '</CardDescription>',
    '<EmptyState title="No projects" description="Create one to start" />',
    '<EmptyState',
    '  description="Create one to start"',
    '/>',
    '<FormError',
    '  many={count > 1}',
    '  code={413}',
    '  onRetry={() => retry()}',
    '  hint="Use a file under 25 MB"',
    '/>',
    '{expired && <p className="hint">Sign in again</p>}',
    '<p className="hint error">The file is larger than 25 MB</p>',
    '<FormError hint="Use a file under 25 MB" />',
    '<span className="hinted">Name</span>',
    '// <Field description="Explain the setting" />',
    '{/* <Field description="Explain the setting" /> */}',
    '/*',
    '<Field description="Explain the setting" />',
    '*/',
    '<meta name="description" content="A page" />',
  ];
  assert.deepEqual(flaggedLines('secondary-text', 'form.jsx', lines), []);
  assert.deepEqual(flaggedLines('secondary-text', 'form.jsx', ['<p className="hint">Pick a name</p>'], 'site'), []);
});

test('the shown-text rules skip a multi-line HTML comment and read what follows it', () => {
  const lines = [
    '<!-- old form',
    '<p class="hint">Pick a name</p>',
    '<span>Draft · Private</span>',
    '--><p class="hint">Pick a name</p>',
    '<span>Draft · Private</span>',
  ];
  assert.deepEqual(flaggedLines('secondary-text', 'form.html', lines), [4]);
  assert.deepEqual(flaggedLines('text-separator', 'form.html', lines), [5]);
});

test('a comment that opens inside a slot is not its text, and a lone opener hides nothing', () => {
  assert.deepEqual(flaggedLines('secondary-text', 'form.vue', [
    '<CardDescription><!--',
    'Manage your settings',
    '-->{{ summary }}</CardDescription>',
    "const marker = '<!--';",
    '<p class="hint">Pick a name</p>',
  ]), [5]);
});

test('a tag that never closes does not slow the linter', () => {
  const started = performance.now();
  flaggedLines('secondary-text', 'form.jsx', ['<Field', ...Array(20_000).fill('  a=1 b=2 c=3')]);
  assert.ok(performance.now() - started < 2000);
});

test('text-separator flags joined words and passes titles, comments, and masks', () => {
  assert.deepEqual(flaggedLines('text-separator', 'row.jsx', [
    '<span>{author} · {date}</span>',
    '<span>Draft &middot; Private</span>',
    '<title>Projects · Acme</title>',
    '{% block title %}{{ name }} · Acme{% endblock %}',
    'document.title = `${name} · Acme`;',
    '// author · date',
    'save(); // author · date',
    '<span>••••••</span>',
  ]), [1, 2]);
});

test('the hook speaks once per agent, and again after a compaction', () => inTempDir((dir) => {
  const context = JSON.parse(fire(dir, edit('/app/Form.tsx', 'x'))).hookSpecificOutput.additionalContext;
  assert.match(context, /design-toolkit:ui-layout/);
  assert.match(context, /design-toolkit:clean-copy/);
  assert.match(context, /Keep legal, consent, privacy, accessibility, and safety text/);
  assert.equal(fire(dir, edit('/app/List.tsx', 'x')), '');
  assert.notEqual(fire(dir, edit('/app/List.tsx', 'x', { agent_id: 'a1' })), '');
  const compact = (session) => fire(dir, { hook_event_name: 'SessionStart', source: 'compact', session_id: session });
  const repeated = JSON.parse(compact('s1')).hookSpecificOutput;
  assert.deepEqual(repeated, { hookEventName: 'SessionStart', additionalContext: context });
  assert.equal(fire(dir, edit('/app/List.tsx', 'x')), '');
  assert.equal(compact('never-touched-ui'), '');
}));

test('every hook exits 0 with node off the PATH, and uses a node it finds in the home folder', () => inTempDir((dir) => {
  const env = { HOME: dir, PATH: join(dir, 'empty'), TMPDIR: dir, CLAUDE_PLUGIN_ROOT: PLUGIN };
  const commands = Object.values(hooks).flat().flatMap((entry) => entry.hooks).map((hook) => hook.command.replace(/^exec sh /, 'exec /bin/sh '));
  for (const command of commands) execFileSync('/bin/sh', ['-c', command], { input: '{}', env });
  const installNode = (folder) => {
    mkdirSync(join(dir, folder), { recursive: true });
    writeFileSync(join(dir, folder, 'node'), `#!/bin/sh\necho "${folder} ran $1"\n`, { mode: 0o755 });
  };
  const nvm = (version) => `.nvm/versions/node/${version}/bin`;
  installNode(nvm('v9.0.0'));
  for (const folder of [nvm('v22.1.0'), '.volta/bin', 'opt/node/bin', '.local/bin']) {
    installNode(folder);
    for (const command of commands) {
      const output = execFileSync('/bin/sh', ['-c', command], { input: '{}', env, encoding: 'utf8' });
      assert.ok(output.startsWith(`${folder} ran `) && output.endsWith('.mjs\n'), output);
    }
  }
}));

// Claude Code runs a hook in PowerShell on Windows without Git Bash. PowerShell has no `exec` there, so it goes on to `node`.
// On Linux and macOS it has an `exec` function, so the test removes it.
const noPowerShell = spawnSync('pwsh', ['-NoProfile', '-Command', 'exit 0']).status !== 0 && 'pwsh is not installed';
test('every hook runs its script in PowerShell', { skip: noPowerShell }, () => inTempDir((dir) => {
  const inPowerShell = (command, payload) => spawnSync('pwsh', ['-NoProfile', '-Command', `Remove-Item Function:exec -ErrorAction Ignore; ${command.replaceAll('${CLAUDE_PLUGIN_ROOT}', PLUGIN)}`], {
    input: JSON.stringify(payload), encoding: 'utf8', env: { ...process.env, TMPDIR: dir },
  });
  const [merge, uiRules] = hooks.PostToolUse.map((entry) => entry.hooks[0].command);
  assert.equal(inPowerShell(merge, { tool_name: 'PowerShell', tool_input: { command: 'ls' }, cwd: dir }).status, 0);
  const { status, stdout } = inPowerShell(uiRules, edit('/app/Form.tsx', 'x'));
  assert.equal(status, 0);
  assert.match(JSON.parse(stdout).hookSpecificOutput.additionalContext, /design-toolkit:ui-layout/);
}));

test('every hook names the same script for sh and for PowerShell', () => {
  for (const { command } of Object.values(hooks).flat().flatMap((entry) => entry.hooks)) {
    assert.match(command, /^exec sh "\$\{CLAUDE_PLUGIN_ROOT\}\/hooks\/run-node\.sh" ("\$\{CLAUDE_PLUGIN_ROOT\}\/hooks\/[\w-]+\.mjs"); node \1$/);
  }
});

test('the hook keeps its markers in a private folder per user', () => inTempDir((dir) => {
  fire(dir, edit('/app/Form.tsx', 'x'));
  const [folder] = readdirSync(dir);
  assert.ok(folder.endsWith(`-${userInfo().uid}`), folder);
  assert.equal(statSync(join(dir, folder)).mode & 0o777, 0o700);
}));

test('the hook reads markup files, and script files only when they draw UI', () => {
  const speaks = (payload) => inTempDir((dir) => fire(dir, payload) !== '');
  assert.ok(speaks({ ...edit('/app/page.html'), tool_name: 'Read' }));
  assert.ok(speaks(edit('/app/panel.js', 'el.innerHTML = `<label>Name</label>`')));
  assert.ok(speaks(edit('/app/Panel.swift', 'Text("Name")')));
  assert.ok(speaks({ ...edit('/app/a.ts'), tool_name: 'MultiEdit', tool_input: { file_path: '/app/a.ts', edits: [{ new_string: '<p>Hi</p>' }] } }));
  const read = (file, content) => ({ ...edit(file), tool_name: 'Read', tool_input: { file_path: file }, tool_response: { type: 'text', file: { filePath: file, content } } });
  assert.ok(speaks(read('/app/panel.js', 'el.innerHTML = `<label>Name</label>`')));
  assert.ok(speaks(read('/app/Panel.swift', 'Text("Name")')));
  for (const response of ['<p>Hi</p>', { content: '<p>Hi</p>' }, [{ type: 'text', text: '<p>Hi</p>' }], { content: [{ type: 'text', text: '<p>Hi</p>' }] }]) {
    assert.ok(speaks({ ...read('/app/panel.js', ''), tool_response: response }), JSON.stringify(response));
  }
  for (const view of ['Text(viewModel.title)', 'Image(systemName: "star")', 'VStack {', 'struct Home: View { var body: some View {']) assert.ok(speaks(edit('/app/Home.swift', view)), view);
  assert.ok(!speaks(edit('/app/Store.swift', 'let items: List<Item> = load(context)')));
  assert.ok(!speaks(read('/app/server.js', 'const port = 80')));
  assert.ok(!speaks(edit('/app/server.js', 'const port = 80')));
  assert.ok(!speaks(edit('/app/server.py', '<p>Hi</p>')));
  assert.ok(!speaks(edit('/app/Form.test.tsx', '<p>Hi</p>')));
});
