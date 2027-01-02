/**
 * Contract tests across the source files: DOM ids the JS looks up must exist
 * in the template, CSS custom properties must be defined (in CSS or by JS at
 * runtime), and every storage key must be documented in GUIDE.md.
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { MAX_NOTE, MAX_PERSONAL_NOTE, MAX_PINS } from '../src/board.mjs';
import { copy } from '../src/copy.mjs';
import { COLLECTIONS_KEY, LEGACY_SAVED_KEY, MAX_COLLECTIONS, MAX_NAME } from '../src/store.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

/** @param {string} relativePath @returns {string} */
function readSource(relativePath) {
  return readFileSync(join(root, relativePath), 'utf8');
}

/** @returns {string[]} */
function sourceScripts() {
  return readdirSync(join(root, 'src')).filter((name) => name.endsWith('.js') || name.endsWith('.mjs'));
}

/** @param {string} text @param {RegExp} pattern @returns {string[]} */
function allMatches(text, pattern) {
  return [...text.matchAll(pattern)].map((match) => match[1]);
}

test('every static id looked up in JS exists in index.template.html', () => {
  const template = readSource('src/index.template.html');
  const templateIds = new Set(allMatches(template, /\bid="([^"]+)"/g));
  const lookupFiles = sourceScripts().map((name) => `src/${name}`);

  /** @type {string[]} */
  const missing = [];
  /** @type {string[]} */
  const referenced = [];
  for (const file of lookupFiles) {
    const source = readSource(file);
    const ids = [
      ...[...source.matchAll(/(?<![A-Za-z0-9_$])\$\(\s*(['"])([^'"]+)\1\s*\)/g)].map((match) => match[2]),
      ...[...source.matchAll(/getElementById\(\s*(['"])([^'"]+)\1\s*\)/g)].map((match) => match[2]),
    ];
    for (const id of ids) {
      referenced.push(id);
      if (!templateIds.has(id)) missing.push(`${file}: ${id}`);
    }
  }

  assert.ok(referenced.length > 0, 'expected at least one literal id lookup');
  assert.deepEqual(missing, [], `ids looked up in JS but missing from the template: ${missing.join(', ')}`);
});

test('index.template.html has no duplicate static ids', () => {
  const template = readSource('src/index.template.html');
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const match of template.matchAll(/\bid="([^"]+)"/g)) {
    const id = match[1];
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const duplicates = [...counts].filter(([, count]) => count > 1).map(([id]) => id);
  assert.deepEqual(duplicates, [], `duplicate ids in template: ${duplicates.join(', ')}`);
});

test('every CSS custom property referenced by the styles is defined in CSS or by JS', () => {
  const css = readdirSync(join(root, 'src/styles'))
    .filter((name) => name.endsWith('.css'))
    .map((name) => readSource(`src/styles/${name}`))
    .join('\n');
  const referenced = new Set(allMatches(css, /var\(\s*(--[A-Za-z0-9_-]+)/g));
  const declared = new Set(allMatches(css, /(--[A-Za-z0-9_-]+)\s*:/g));
  const setByJs = new Set();
  for (const file of sourceScripts()) {
    const source = readSource(join('src', file));
    for (const match of source.matchAll(/\.setProperty\(\s*(['"])(--[A-Za-z0-9_-]+)\1/g)) {
      setByJs.add(match[2]);
    }
  }

  const undefinedVars = [...referenced].filter((name) => !declared.has(name) && !setByJs.has(name));
  assert.deepEqual(undefinedVars, [], `CSS custom properties used but never defined: ${undefinedVars.join(', ')}`);
});

test('every literal pinboard.* storage key is documented in GUIDE.md', () => {
  const guide = readSource('GUIDE.md');
  /** @type {Map<string, string[]>} */
  const keys = new Map();
  for (const file of sourceScripts()) {
    const source = readSource(join('src', file));
    for (const match of source.matchAll(/(['"])(pinboard\.[A-Za-z0-9._-]+)\1/g)) {
      const key = match[2];
      const files = keys.get(key) ?? [];
      if (!files.includes(file)) files.push(file);
      keys.set(key, files);
    }
  }

  assert.ok(keys.size > 0, 'expected at least one literal pinboard.* key in src');
  const undocumented = [...keys.keys()].filter((key) => !guide.includes(key));
  assert.deepEqual(undocumented, [], `storage keys missing from GUIDE.md: ${undocumented.join(', ')}`);
});

test('store.mjs storage key exports are documented in GUIDE.md', () => {
  const guide = readSource('GUIDE.md');
  assert.ok(guide.includes(COLLECTIONS_KEY), `GUIDE.md does not mention ${COLLECTIONS_KEY}`);
  assert.ok(guide.includes(LEGACY_SAVED_KEY), `GUIDE.md does not mention ${LEGACY_SAVED_KEY}`);
});

test('documented limits and template maxlengths match the code constants', () => {
  const readme = readSource('README.md');
  const guide = readSource('GUIDE.md');
  const template = readSource('src/index.template.html');

  const captionMax = /id="caption"[^>]*maxlength="(\d+)"/.exec(template)?.[1];
  const personalMax = /id="personalNoteInput"[^>]*maxlength="(\d+)"/.exec(template)?.[1];
  const nameMax = /id="newCollectionName"[^>]*maxlength="(\d+)"/.exec(template)?.[1];
  assert.equal(Number(captionMax), MAX_NOTE, 'description maxlength in template');
  assert.equal(Number(personalMax), MAX_PERSONAL_NOTE, 'personal note maxlength in template');
  assert.equal(Number(nameMax), MAX_NAME, 'collection name maxlength in template');

  assert.ok(readme.includes(`Up to ${MAX_PINS} pins`), 'README pins limit');
  assert.ok(readme.includes(`Descriptions <=${MAX_NOTE} characters.`), 'README description limit');
  assert.ok(readme.includes(`Personal notes <=${MAX_PERSONAL_NOTE} characters`), 'README personal note limit');
  assert.ok(readme.includes(`Up to ${MAX_COLLECTIONS} collections per browser`), 'README collection limit');
  assert.ok(
    guide.includes(`Limits: ${MAX_COLLECTIONS} collections, ${MAX_PINS} pins per`),
    'GUIDE collection and pin limits',
  );
  assert.ok(
    guide.includes(
      `${MAX_NAME}-character collection names, ${MAX_NOTE}-character descriptions and ${MAX_PERSONAL_NOTE}-character personal notes`,
    ),
    'GUIDE name, description and personal note limits',
  );
});

test('manifest copy stays in sync with the copy catalogue', () => {
  const manifest = JSON.parse(readSource('manifest.webmanifest'));
  assert.equal(manifest.name, `${copy['meta.title']} - the Climbing Works`);
  assert.equal(manifest.short_name, copy['meta.appTitle']);
  assert.equal(manifest.description, copy['meta.description']);
});
