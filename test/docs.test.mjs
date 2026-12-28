/**
 * Documentation guards: local links and images in documentation files must
 * resolve, npm commands must name real package.json scripts, and backticked
 * repo paths must point at files or directories that exist.
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const docFiles = [
  'README.md',
  'GUIDE.md',
  'CONTRIBUTING.md',
  ...readdirSync(join(root, 'docs'))
    .filter((name) => name.endsWith('.md'))
    .sort()
    .map((name) => `docs/${name}`),
];
const ignoredDirs = new Set(['.git', '.backup', 'node_modules']);

/**
 * @param {string} relativePath
 * @returns {string}
 */
function readSource(relativePath) {
  return readFileSync(join(root, relativePath), 'utf8');
}

/**
 * @param {string} path
 * @returns {boolean}
 */
function exists(path) {
  try {
    statSync(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * @param {string} path
 * @returns {boolean}
 */
function isFile(path) {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

/**
 * @returns {string[]}
 */
function repoFiles() {
  /** @type {string[]} */
  const files = [];
  /**
   * @param {string} dir
   * @returns {void}
   */
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (ignoredDirs.has(entry.name)) continue;
        walk(join(dir, entry.name));
      } else if (entry.isFile()) {
        files.push(relative(root, join(dir, entry.name)).split(sep).join('/'));
      }
    }
  };
  walk(root);
  return files;
}

/**
 * Strip inline-link title, anchor and query bits, then decode the path.
 *
 * @param {string} target
 * @returns {string}
 */
function localPathPart(target) {
  let end = target.length;
  const hash = target.indexOf('#');
  const query = target.indexOf('?');
  if (hash !== -1) end = Math.min(end, hash);
  if (query !== -1) end = Math.min(end, query);
  const raw = target.slice(0, end);
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/**
 * Collect inline markdown links and images that point at local paths.
 *
 * @param {string} markdown
 * @returns {{ kind: 'link' | 'image', target: string }[]}
 */
function localReferences(markdown) {
  /** @type {{ kind: 'link' | 'image', target: string }[]} */
  const references = [];
  /**
   * @param {'link' | 'image'} kind
   * @param {string} raw
   * @returns {void}
   */
  const add = (kind, raw) => {
    let target = raw.trim();
    if (target.startsWith('<') && target.endsWith('>')) target = target.slice(1, -1).trim();
    if (!target || target.startsWith('#')) return;
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(target)) return;
    if (target.startsWith('//')) return;
    references.push({ kind, target });
  };

  const linkPattern = /\[((?:[^[\]]|\[[^[\]]*\])*)\]\(\s*(<[^>]+>|[^)\s]+)(?:\s+["'][^)]*["'])?\s*\)/g;
  for (const match of markdown.matchAll(linkPattern)) {
    const index = match.index ?? 0;
    if (index > 0 && markdown[index - 1] === '!') continue;
    add('link', match[2]);
  }

  const imagePattern = /!\[[^[\]]*\]\(\s*(<[^>]+>|[^)\s]+)(?:\s+["'][^)]*["'])?\s*\)/g;
  for (const match of markdown.matchAll(imagePattern)) {
    add('image', match[1]);
  }

  return references;
}

/**
 * @param {string} docFile
 * @param {string} target
 * @returns {string | null}
 */
function resolveDocTarget(docFile, target) {
  const part = localPathPart(target);
  if (!part) return null;
  if (part.startsWith('/')) return resolve(root, part.slice(1));
  return resolve(dirname(join(root, docFile)), part);
}

/**
 * @param {string} markdown
 * @returns {string}
 */
function stripFencedCode(markdown) {
  return markdown.replace(/```[\s\S]*?```/g, '');
}

/**
 * @param {string} token
 * @returns {string}
 */
function cleanToken(token) {
  return token.replace(/^[()[\]{}'",;:]+/, '').replace(/[()[\]{}'",;:]+$/, '');
}

/**
 * @param {string} token
 * @param {Set<string>} rootEntries
 * @returns {boolean}
 */
function looksLikeRepoPath(token, rootEntries) {
  if (!token) return false;
  if (token.includes('*') || token.includes('?') || token.includes('<') || token.includes('>')) return false;
  if (token.includes('...') || token.includes('…')) return false;
  if (token.startsWith('#') || token.startsWith('//') || token.startsWith('/*')) return false;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(token)) return false;
  if (token.includes('/')) {
    const first = token.split('/')[0];
    if (rootEntries.has(first)) return true;
    return /\.[a-zA-Z0-9]+$/.test(token) || token.endsWith('/');
  }
  if (rootEntries.has(token)) return true;
  return /\.(?:mjs|cjs|js|json|html|css|svg|md|yml|yaml|toml|txt|png|jpe?g|gif|webp|ico|webmanifest|lock)$/i.test(
    token,
  );
}

/**
 * @param {string} token
 * @param {Set<string>} rootEntries
 * @param {Map<string, string[]>} basenameIndex
 * @returns {boolean}
 */
function repoPathExists(token, rootEntries, basenameIndex) {
  const clean = token.endsWith('/') ? token.slice(0, -1) : token;
  if (token.includes('/')) return exists(resolve(root, clean));
  if (rootEntries.has(token)) return exists(join(root, token));
  return basenameIndex.has(token);
}

test('local markdown links in documentation files resolve to existing paths', () => {
  /** @type {string[]} */
  const missing = [];
  let checked = 0;
  for (const docFile of docFiles) {
    for (const reference of localReferences(readSource(docFile))) {
      if (reference.kind !== 'link') continue;
      const path = resolveDocTarget(docFile, reference.target);
      if (!path) continue;
      checked += 1;
      if (!exists(path)) missing.push(`${docFile}: ${reference.target}`);
    }
  }
  assert.ok(checked > 0, 'expected at least one local markdown link');
  assert.deepEqual(missing, [], `local markdown links point at missing paths:\n${missing.join('\n')}`);
});

test('local image references in documentation files exist', () => {
  /** @type {string[]} */
  const missing = [];
  let readmeImages = 0;
  for (const docFile of docFiles) {
    for (const reference of localReferences(readSource(docFile))) {
      if (reference.kind !== 'image') continue;
      if (docFile === 'README.md') readmeImages += 1;
      const path = resolveDocTarget(docFile, reference.target);
      if (!path) continue;
      if (!isFile(path)) missing.push(`${docFile}: ${reference.target}`);
    }
  }
  assert.ok(readmeImages > 0, 'expected at least one local image in README.md');
  assert.deepEqual(missing, [], `image references point at missing files:\n${missing.join('\n')}`);
});

const npmBuiltins = new Set([
  'access',
  'add',
  'adduser',
  'audit',
  'bin',
  'bugs',
  'cache',
  'ci',
  'clean-install',
  'completion',
  'config',
  'create',
  'dedupe',
  'doctor',
  'exec',
  'explain',
  'find',
  'fund',
  'get',
  'help',
  'hook',
  'i',
  'init',
  'install',
  'issues',
  'link',
  'list',
  'login',
  'logout',
  'ls',
  'outdated',
  'owner',
  'pack',
  'ping',
  'pkg',
  'prefix',
  'profile',
  'prune',
  'publish',
  'query',
  'rebuild',
  'repo',
  'restart',
  'root',
  'search',
  'set',
  'start',
  'stop',
  'team',
  'token',
  'uninstall',
  'unlink',
  'update',
  'upgrade',
  'version',
  'view',
  'whoami',
  'why',
  'x',
]);

test('npm commands in documentation files name existing package.json scripts', () => {
  /** @type {{ scripts?: Record<string, string> }} */
  const pkg = JSON.parse(readSource('package.json'));
  const scripts = new Set(Object.keys(pkg.scripts ?? {}));
  /** @type {string[]} */
  const missing = [];
  /** @type {string[]} */
  const seen = [];

  for (const docFile of docFiles) {
    const text = readSource(docFile);

    for (const match of text.matchAll(/\bnpm\s+run\s+([A-Za-z0-9][\w:.-]*)/g)) {
      const name = match[1];
      seen.push(`${docFile}: npm run ${name}`);
      if (!scripts.has(name)) missing.push(`${docFile}: npm run ${name}`);
    }

    for (const match of text.matchAll(/\bnpm\s+([A-Za-z][\w:.-]*)/g)) {
      const name = match[1];
      if (name === 'run' || npmBuiltins.has(name)) continue;
      if (name === 'test' || name.includes(':') || scripts.has(name)) {
        seen.push(`${docFile}: npm ${name}`);
        if (!scripts.has(name)) missing.push(`${docFile}: npm ${name}`);
      }
    }
  }

  assert.ok(
    seen.some((entry) => entry.includes('npm run ')),
    'expected at least one npm run command',
  );
  assert.ok(
    seen.some((entry) => entry.endsWith('npm test')),
    'expected npm test to be checked',
  );
  assert.deepEqual(missing, [], `npm commands name missing package.json scripts:\n${missing.join('\n')}`);
});

test('backticked repo paths in documentation files exist', () => {
  const rootEntries = new Set(readdirSync(root));
  /** @type {Map<string, string[]>} */
  const basenameIndex = new Map();
  for (const file of repoFiles()) {
    const base = file.split('/').pop() ?? file;
    const matches = basenameIndex.get(base) ?? [];
    matches.push(file);
    basenameIndex.set(base, matches);
  }

  /** @type {string[]} */
  const missing = [];
  let checked = 0;

  for (const docFile of docFiles) {
    const text = stripFencedCode(readSource(docFile));
    for (const span of text.matchAll(/`([^`]+)`/g)) {
      for (const rawToken of span[1].split(/\s+/)) {
        const token = cleanToken(rawToken);
        if (!looksLikeRepoPath(token, rootEntries)) continue;
        checked += 1;
        if (!repoPathExists(token, rootEntries, basenameIndex)) missing.push(`${docFile}: ${token}`);
      }
    }
  }

  assert.ok(checked > 0, 'expected at least one backticked repo path');
  assert.deepEqual(missing, [], `backticked repo paths do not exist:\n${missing.join('\n')}`);
});
