#!/usr/bin/env node
// PostToolUse: the first time an agent reads or edits UI code, puts the short copy and layout rules in its context.
// SessionStart after a compaction: repeats it to a session that had it, since the summary drops the rules. Always exits 0.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MARKUP_FILES = new Set(['.tsx', '.jsx', '.vue', '.svelte', '.astro', '.html', '.htm', '.css', '.scss']);
// These files are often not UI, so the text read or written must show that it draws one.
const DRAWS_UI = {
  '.js': /<(?:div|span|p|button|label|input|section|h[1-6])\b|\.(?:textContent|innerHTML)\s*=/,
  '.swift': /\bimport SwiftUI\b|\bsome View\b|\b(?:Text|Label|Button|Toggle|Image|TextField|SecureField|Picker)\(|\b(?:[HVZ]Stack|List|Form|ScrollView|NavigationStack)\s*[({]/,
};
DRAWS_UI['.ts'] = DRAWS_UI['.js'];
DRAWS_UI['.mjs'] = DRAWS_UI['.js'];
const NOT_PRODUCT_UI = /[\\/]node_modules[\\/]|\.(?:test|spec)\.\w+$/;

const NOTICE = `design-toolkit: this is UI code. If you build or change what a user sees, these rules apply:
- Default to no secondary text. A field, heading, or control has one label, with no caption, hint, or description under it. Add one only when the user cannot act without it.
- Never write text that explains the design, reassures, or restates what the screen shows. State each fact once per page, with one term per concept.
- Show only data the user can act on. One dominant element and one filled primary button per view.
- Before you report the work as done, list each string you added and delete every one the user can act without. Keep legal, consent, privacy, accessibility, and safety text. Leave text you did not add or change, and report it instead.
Load design-toolkit:ui-layout before you write an app screen, and design-toolkit:clean-copy before you write its text. Marketing pages use design-toolkit:site-taste instead. The repo's own design guide wins.`;

// A read's response is an object with the file, or, from another harness, a string, a content field, or content blocks.
function responseText(response) {
  if (Array.isArray(response)) return response.map(responseText).join('\n');
  if (typeof response !== 'object' || response === null) return typeof response === 'string' ? response : '';
  return responseText(response.file?.content ?? response.content ?? response.text);
}

const seenText = (input, response) => [responseText(response), input.content, input.new_string, ...(input.edits ?? []).map((edit) => edit.new_string)]
  .filter((text) => typeof text === 'string').join('\n');

export function touchesUi(input = {}, response = null) {
  const path = input.file_path;
  if (typeof path !== 'string' || NOT_PRODUCT_UI.test(path)) return false;
  const extension = extname(path).toLowerCase();
  return MARKUP_FILES.has(extension) || Boolean(DRAWS_UI[extension]?.test(seenText(input, response)));
}

// A subagent has its own context, so it gets its own notice.
function markerPath({ session_id: session, agent_id: agent = '' }) {
  const key = createHash('sha256').update(`${session}/${agent}`).digest('hex');
  return join(tmpdir(), `design-toolkit-ui-rules-${userInfo().uid}`, key);
}

function claimFirstNotice(payload) {
  const marker = markerPath(payload);
  mkdirSync(join(marker, '..'), { recursive: true, mode: 0o700 });
  try {
    writeFileSync(marker, '', { flag: 'wx' });
    return true;
  } catch (err) {
    if (err.code === 'EEXIST') return false;
    throw err;
  }
}

function main() {
  const payload = JSON.parse(readFileSync(0, 'utf8'));
  if (!payload.session_id) return;
  const event = payload.hook_event_name === 'SessionStart' ? 'SessionStart' : 'PostToolUse';
  const due = event === 'SessionStart'
    ? existsSync(markerPath(payload))
    : touchesUi(payload.tool_input, payload.tool_response) && claimFirstNotice(payload);
  if (!due) return;
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: NOTICE } }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (err) {
    console.error(`ui-rules hook: ${err.message}`);
  }
}
