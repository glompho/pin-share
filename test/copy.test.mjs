import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { copy, t } from '../src/copy.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

/** @param {string} relativePath @returns {string} */
function readSource(relativePath) {
  return readFileSync(join(root, relativePath), 'utf8');
}

const template = readSource('src/index.template.html');
const sourceFiles = readdirSync(join(root, 'src'))
  .filter((name) => name.endsWith('.js') || name.endsWith('.mjs'))
  .map((name) => `src/${name}`);
const jsSources = sourceFiles.map((file) => readSource(file)).join('\n');

/** @param {string} text @returns {string[]} */
function templateKeys(text) {
  return [...text.matchAll(/\{\{([A-Za-z0-9_.-]+)\}\}/g)].map((match) => match[1]);
}

/** @param {string} text @returns {string[]} */
function callsToT(text) {
  return [...text.matchAll(/\bt\(\s*(['"])([A-Za-z0-9_.-]+)\1/g)].map((match) => match[2]);
}

test('the copy catalogue holds non-empty strings', () => {
  const entries = Object.entries(copy);
  assert.ok(entries.length > 0);
  for (const [key, value] of entries) {
    assert.equal(typeof value, 'string', `${key} is a string`);
    assert.ok(value.trim() !== '', `${key} is non-empty`);
  }
});

test('template placeholders resolve to copy keys without runtime placeholders', () => {
  const keys = templateKeys(template);
  assert.ok(keys.length > 0);
  for (const key of keys) {
    assert.ok(Object.hasOwn(copy, key), `missing template copy key: ${key}`);
    assert.doesNotMatch(copy[key], /\{[A-Za-z0-9_]+\}/, `template copy key needs a literal value: ${key}`);
  }
});

test('every t() call names a copy key', () => {
  const keys = callsToT(jsSources);
  assert.ok(keys.length > 0);
  for (const key of keys) {
    assert.ok(Object.hasOwn(copy, key), `missing runtime copy key: ${key}`);
  }
});

test('every copy key is used by the template or a module', () => {
  const used = new Set(templateKeys(template));
  for (const key of callsToT(jsSources)) used.add(key);
  const allText = `${template}\n${jsSources}`;
  const unused = Object.keys(copy).filter((key) => {
    if (used.has(key)) return false;
    return !allText.includes(`'${key}'`) && !allText.includes(`"${key}"`);
  });
  assert.deepEqual(unused, [], `unused copy keys: ${unused.join(', ')}`);
});

test('t replaces placeholders and rejects missing keys or values', () => {
  assert.equal(t('collections.renamed', { name: 'Sunday' }), 'Renamed to "Sunday".');
  assert.equal(t('common.pinCountMany', { count: 3 }), '3 pins');
  assert.throws(() => t('missing.key'), /Missing copy key/);
  assert.throws(() => t('collections.renamed'), /Missing copy value "name"/);
});
