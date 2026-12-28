/**
 * Regression tests for the build guard's line endings.
 *
 * Git hands a Windows checkout CRLF sources and a Linux CI checkout LF ones.
 * Either must build a page that `build.mjs --check` accepts, and the page must
 * not end up mixing the two. These run everywhere: each copies the project to a
 * temp directory, rewrites the sources to the line endings under test, and
 * builds there.
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  closeSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

/**
 * @param {string} [relative]
 * @returns {string[]}
 */
function sourceFiles(relative = 'src') {
  return readdirSync(join(root, relative), { withFileTypes: true }).flatMap((entry) => {
    const path = `${relative}/${entry.name}`;
    return entry.isDirectory() ? sourceFiles(path) : [path];
  });
}

const SOURCES = sourceFiles();

/* Build output goes to a log file rather than a pipe, so this works even where
   spawning a child with piped stdio is not allowed. */
/**
 * @param {string} dir
 * @param {...string} args
 * @returns {{ status: number | null, output: string }}
 */
function runBuild(dir, ...args) {
  const log = join(dir, 'build.log');
  const fd = openSync(log, 'w');
  try {
    const { status } = spawnSync(process.execPath, ['scripts/build.mjs', ...args], {
      cwd: dir,
      stdio: ['ignore', fd, fd],
    });
    return { status, output: readFileSync(log, 'utf8') };
  } finally {
    closeSync(fd);
  }
}

/** @returns {string} */
function makeProject() {
  /* The temp project lives under the repo so build.mjs can resolve esbuild and
     the repo's package.json; `.tmp-*` is ignored by git and check:commit. */
  const dir = mkdtempSync(join(root, '.tmp-pin-share-eol-'));
  mkdirSync(join(dir, 'scripts'), { recursive: true });
  cpSync(join(root, 'scripts/build.mjs'), join(dir, 'scripts/build.mjs'));
  cpSync(join(root, 'package.json'), join(dir, 'package.json'));
  cpSync(join(root, 'src'), join(dir, 'src'), { recursive: true });
  cpSync(join(root, 'sw.js'), join(dir, 'sw.js'));
  cpSync(join(root, 'manifest.webmanifest'), join(dir, 'manifest.webmanifest'));
  cpSync(join(root, 'icons'), join(dir, 'icons'), { recursive: true });
  return dir;
}

/** @param {string} text @returns {string} */
const toCrlf = (text) => text.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n');
/** @param {string} text @returns {string} */
const toLf = (text) => text.replace(/\r\n/g, '\n');
/**
 * @param {string} path
 * @param {(text: string) => string} transform
 * @returns {void}
 */
const rewrite = (path, transform) => writeFileSync(path, transform(readFileSync(path, 'utf8')));

/* How many of the page's lines end CRLF, and how many lines it has. */
/**
 * @param {string} text
 * @returns {{ total: number, crlf: number }}
 */
function endings(text) {
  const lines = text.split('\n');
  lines.pop(); // the empty tail after the final newline
  return { total: lines.length, crlf: lines.filter((line) => line.endsWith('\r')).length };
}

/**
 * @param {(dir: string) => void} body
 * @returns {void}
 */
function withProject(body) {
  const dir = makeProject();
  try {
    body(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('a CRLF checkout builds a uniformly CRLF page', () => {
  withProject((dir) => {
    for (const file of SOURCES) rewrite(join(dir, file), toCrlf);

    const built = runBuild(dir);
    assert.equal(built.status, 0, built.output);

    const page = readFileSync(join(dir, 'index.html'), 'utf8');
    const eol = endings(page);
    assert.ok(eol.total > 1000, `the page has ${eol.total} lines`);
    assert.equal(eol.crlf, eol.total, 'every line ends CRLF, so none is mixed');

    const check = runBuild(dir, '--check');
    assert.equal(check.status, 0, check.output);
  });
});

test('an LF checkout builds a uniformly LF page', () => {
  withProject((dir) => {
    for (const file of SOURCES) rewrite(join(dir, file), toLf);

    const built = runBuild(dir);
    assert.equal(built.status, 0, built.output);

    const page = readFileSync(join(dir, 'index.html'), 'utf8');
    const eol = endings(page);
    assert.ok(eol.total > 1000, `the page has ${eol.total} lines`);
    assert.equal(eol.crlf, 0, 'no line ends CRLF');

    const check = runBuild(dir, '--check');
    assert.equal(check.status, 0, check.output);
  });
});

test('--check ignores line endings but not content', () => {
  withProject((dir) => {
    assert.equal(runBuild(dir).status, 0);

    const page = join(dir, 'index.html');
    rewrite(page, toLf);
    assert.equal(runBuild(dir, '--check').status, 0, 'an LF page matches CRLF sources');

    rewrite(page, toCrlf);
    assert.equal(runBuild(dir, '--check').status, 0, 'a CRLF page matches CRLF sources');

    writeFileSync(page, readFileSync(page, 'utf8').replace('Works Pins', 'Works Pinz'));
    const stale = runBuild(dir, '--check');
    assert.notEqual(stale.status, 0, 'a changed page is still out of date');
    assert.match(stale.output, /out of date/);
  });
});

test('the shell cache name follows the shell contents', () => {
  withProject((dir) => {
    assert.equal(runBuild(dir).status, 0);
    const swPath = join(dir, 'sw.js');
    /** @param {string} file @returns {string} */
    const cacheOf = (file) => /const CACHE = '([^']+)';/.exec(readFileSync(file, 'utf8'))?.[1] ?? '';
    const first = cacheOf(swPath);
    assert.match(first, /^pinboard-shell-[0-9a-f]{10}$/);
    assert.equal(runBuild(dir, '--check').status, 0);

    const manifestPath = join(dir, 'manifest.webmanifest');
    writeFileSync(manifestPath, readFileSync(manifestPath, 'utf8').replace('Works Pins', 'Works Pins '));
    const stale = runBuild(dir, '--check');
    assert.notEqual(stale.status, 0, 'a changed manifest outdates the cache name');
    assert.match(stale.output, /sw\.js cache name is out of date/);

    assert.equal(runBuild(dir).status, 0);
    assert.notEqual(cacheOf(swPath), first, 'the rebuilt cache gets a new name');
    assert.equal(runBuild(dir, '--check').status, 0);
  });
});
