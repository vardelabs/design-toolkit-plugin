// The "design-system-sync" block of a repo's .design-toolkit.json. The merge hook and sync.mjs both read it.
export const CONFIG_NAME = '.design-toolkit.json';
const KEY = 'design-system-sync';
const ARTIFACT_URL = /^https:\/\/claude\.ai\/(code\/)?artifact\/[\w-]+$/;
const PYTHON_VERSION = /^\d+\.\d+$/;
// GitHub's own rule: up to 39 characters, and a hyphen only between two letters or digits.
const GITHUB_LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;

// GitHub's file list has no `./` form, so a `.` segment could never match a changed file.
const isRelativeInside = (path) =>
  typeof path === 'string' && path.replace(/\/$/, '').split('/').every((part) => part && part !== '.' && part !== '..');
const isCommand = (argv) => Array.isArray(argv) && argv.length > 0 && argv.every((arg) => typeof arg === 'string' && arg);

const CHECKS = [
  ['artifact', (v) => typeof v === 'string' && ARTIFACT_URL.test(v), 'a claude.ai artifact URL'],
  ['sourcePaths', (v) => Array.isArray(v) && v.length > 0 && v.every(isRelativeInside), 'a list of repo-relative paths'],
  ['build', isCommand, 'a command as a list of arguments'],
  ['measure', isCommand, 'a command as a list of arguments'],
  ['out', isRelativeInside, 'a repo-relative path'],
  ['python', (v) => v === undefined || (typeof v === 'string' && PYTHON_VERSION.test(v)), 'a version such as "3.10"'],
  ['knownFails', (v) => v === undefined || (Array.isArray(v) && v.every((s) => typeof s === 'string')), 'a list of strings'],
  // An empty prefix would match every card and quietly turn off card removal.
  ['keepCards', (v) => v === undefined || (Array.isArray(v) && v.every((s) => typeof s === 'string' && s)), 'a list of card name prefixes'],
  ['owner', (v) => v === undefined || (typeof v === 'string' && GITHUB_LOGIN.test(v)), 'a GitHub login'],
];

// JSON.parse quotes the text it failed on, and this text comes from a PR, so its message must not travel.
function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${CONFIG_NAME} is not valid JSON`);
  }
}

// Returns the block, or null when the repo declares none; throws on a block that cannot be used.
export function parseSyncConfig(text) {
  const block = parseJson(text)?.[KEY];
  if (block === undefined) return null;
  for (const [field, valid, expected] of CHECKS) {
    if (!valid(block?.[field])) throw new Error(`${KEY} "${field}" must be ${expected}`);
  }
  return block;
}

// GitHub logins ignore case. With no owner, whoever merges keeps the library in step.
export const ownedByAnother = (config, login) =>
  Boolean(config.owner) && config.owner.toLowerCase() !== login.trim().toLowerCase();

const covers = (sourcePath, file) =>
  sourcePath.endsWith('/') ? file.startsWith(sourcePath) : file === sourcePath || file.startsWith(`${sourcePath}/`);

export const touchesSource = (files, sourcePaths) =>
  files.some((file) => sourcePaths.some((sourcePath) => covers(sourcePath, file)));
