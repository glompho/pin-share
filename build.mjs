/**
 * Builds the single-file page: index.html = template + styles + script + the
 * hand-drawn plan.
 *
 *   node build.mjs
 *
 * Everything is inlined rather than linked so the page is one portable file —
 * no server, no assets, no build step for whoever receives it. The SVG already
 * carries the Excalifont as a data URI, so the headings and the plan labels
 * share one embedded font.
 *
 * The map's own <text> labels are read here to produce the AREAS table and the
 * MAP dimensions, so the drawing is the single source of truth for area names.
 *
 * Edit src/index.template.html (markup), src/styles.css and src/app.js.
 * Never hand-edit index.html: it is generated from those three.
 */
import { createHash } from 'node:crypto';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { readAreaLabels } from './src/svg-plan.mjs';

const here = new URL('.', import.meta.url);
const templateUrl = new URL('src/index.template.html', here);
const cssUrl = new URL('src/styles.css', here);
const jsUrl = new URL('src/app.js', here);
const mapUrl = new URL('src/map.svg', here);
const outUrl = new URL('index.html', here);
const swUrl = new URL('sw.js', here);

/* The hosted shell caches these files beside index.html. */
const SHELL_ASSETS = [
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
];

const template = readFileSync(templateUrl, 'utf8');
const css = readFileSync(cssUrl, 'utf8');
const js = readFileSync(jsUrl, 'utf8');

let svg = readFileSync(mapUrl, 'utf8')
  .replace(/^<\?xml[\s\S]*?\?>\s*/, '')
  .replace(/<!DOCTYPE[\s\S]*?>\s*/, '')
  .trim();

if (!svg.startsWith('<svg')) throw new Error('map.svg did not start with an <svg> element');
svg = svg.replace(/^<svg\b/, '<svg aria-hidden="true" focusable="false"');

/* The plan is drawn in ink, and the palette decides which ink: read it from the
   stylesheet so the drawing and the controls around it cannot drift apart.
   Excalidraw exports the same #1e1e1e for every stroke and label. */
const inkMatch = /--ink:\s*(#[0-9a-fA-F]{3,8})/.exec(css);
if (!inkMatch) throw new Error('styles.css has no --ink token to draw the plan in');
const MAP_INK = inkMatch[1];
svg = svg.replace(/#1e1e1e/gi, MAP_INK);

/* ------------------------------------------------------- the plan's labels --- */

const plan = readAreaLabels(svg);
if (!plan.areas.length) throw new Error('map.svg contains no area labels');

const mapDims = `{ w: ${plan.w}, h: ${plan.h} }`;
const quoteName = (name) => `'${name.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
/* The generated lines are the only ones this file writes, so they take their
   newline from the template. Git hands out CRLF on a Windows checkout, and
   hard-coding `\n` here left the page with mixed endings, which made
   `--check` fail on exactly the checkouts it is meant to guard. */
const EOL = template.includes('\r\n') ? '\r\n' : '\n';
const areaTable = [
  '[',
  ...plan.areas.map((area) => `    { name: ${quoteName(area.name)}, x: ${area.x}, y: ${area.y} },`),
  '  ]',
].join(EOL);

for (const marker of ['<!--MAP-->', '<!--STYLES-->', '<!--SCRIPT-->']) {
  if (!template.includes(marker)) throw new Error(`template is missing the ${marker} placeholder`);
}
const MAP_PLACEHOLDER = '/*MAP_DIMS*/ { w: 1, h: 1 }';
const AREAS_PLACEHOLDER = '/*AREAS_TABLE*/ []';
for (const token of [MAP_PLACEHOLDER, AREAS_PLACEHOLDER]) {
  if (!js.includes(token)) throw new Error(`app.js is missing the ${token} placeholder`);
}

/* The page is a classic script, so strip the ES modules' imports and `export`
   keywords and inline them inside the app IIFE. Node imports the same files
   with both intact. Order matters: store and the app modules rely on the
   bindings already in scope from earlier entries. */
const MODULES = [
  { marker: '/*BOARD*/', path: 'src/board.mjs', label: 'board.mjs', expected: ['readBoard', 'COLOURS'] },
  { marker: '/*STORE*/', path: 'src/store.mjs', label: 'store.mjs', expected: ['readCollections', 'mergeIntoStore'] },
  {
    marker: '/*GEOMETRY*/',
    path: 'src/geometry.mjs',
    label: 'geometry.mjs',
    expected: ['parseTransform', 'nearestWallPoint', 'bubbleCandidates'],
  },
  {
    marker: '/*MARKERS*/',
    path: 'src/markers.mjs',
    label: 'markers.mjs',
    expected: ['renderMarkers', 'placeBubbles', 'buildWalls'],
  },
  {
    marker: '/*HISTORY*/',
    path: 'src/history.mjs',
    label: 'history.mjs',
    expected: ['commit', 'applySnapshot', 'refreshUndoControls'],
  },
  {
    marker: '/*COLLECTIONS*/',
    path: 'src/collections-ui.mjs',
    label: 'collections-ui.mjs',
    expected: ['renderCollections', 'applyImport', 'shareCollection'],
  },
  {
    marker: '/*COMPOSER*/',
    path: 'src/composer.mjs',
    label: 'composer.mjs',
    expected: ['openComposer', 'submitPin', 'startPicking'],
  },
];
const asInlineModule = (source) =>
  source
    .replace(/^import[^\r\n]*;[ \t]*\r?\n?/gm, '')
    .replace(/^export\s+(?=(?:const|let|var|function|class|async)\b)/gm, '');
for (const item of MODULES) {
  if (!js.includes(item.marker)) throw new Error(`app.js is missing the ${item.marker} placeholder`);
  item.source = readFileSync(new URL(item.path, here), 'utf8');
  item.inlined = asInlineModule(item.source);
  if (/^\s*(?:import|export)\b/m.test(item.inlined)) {
    throw new Error(`${item.path} did not inline cleanly`);
  }
  for (const token of item.expected) {
    if (!item.inlined.includes(token)) throw new Error(`${item.path} is missing ${token}`);
  }
}

/* Pass each replacement as a function: a raw string would let `$&`, `$'`
   and friends inside the inlined source be read as replacement patterns. */
let script = js;
for (const item of MODULES) script = script.replace(item.marker, () => item.inlined);
script = script.replace(MAP_PLACEHOLDER, () => mapDims).replace(AREAS_PLACEHOLDER, () => areaTable);

const html = template
  .replace('<!--MAP-->', () => svg)
  .replace('<!--STYLES-->', () => css)
  .replace('<!--SCRIPT-->', () => script);

const external = /<script[^>]+src=|<link[^>]+href=["'](?!data:)|@import|url\((?!["']?data:)/;
if (external.test(html.replace(/<!--[\s\S]*?-->/g, ''))) {
  throw new Error('the built page still references an external asset');
}

/* `node build.mjs --check` verifies the committed page matches the sources
   without writing anything — handy as a CI or pre-commit guard. Line endings
   are not content: a checkout may hold CRLF or LF depending on the platform
   and Git's settings, and either is the same page. */
const withoutEol = (text) => text.replace(/\r\n/g, '\n');

/* The service worker cache is named after the shell it holds, so changing the
   page, manifest or icons gives the next deploy a fresh cache without anyone
   remembering to bump a version string. */
const shellHash = createHash('sha256').update(withoutEol(html));
for (const file of SHELL_ASSETS) {
  shellHash.update(`\0${file}\0`);
  shellHash.update(readFileSync(new URL(file, here)));
}
const cacheName = `pinboard-shell-${shellHash.digest('hex').slice(0, 10)}`;
const CACHE_LINE = /^const CACHE = '[^']*';$/m;
const swSource = readFileSync(swUrl, 'utf8');
if (!CACHE_LINE.test(swSource)) throw new Error('sw.js is missing its `const CACHE = ...` line');
const swExpected = swSource.replace(CACHE_LINE, () => `const CACHE = '${cacheName}';`);

if (process.argv.includes('--check')) {
  let existing = '';
  try {
    existing = readFileSync(outUrl, 'utf8');
  } catch {
    /* a missing index.html is out of date too */
  }
  let existingSw = '';
  try {
    existingSw = readFileSync(swUrl, 'utf8');
  } catch {
    /* a missing sw.js is out of date too */
  }
  let stale = false;
  if (withoutEol(existing) !== withoutEol(html)) {
    console.error('index.html is out of date — run `node build.mjs`.');
    stale = true;
  }
  if (withoutEol(existingSw) !== withoutEol(swExpected)) {
    console.error('sw.js cache name is out of date — run `node build.mjs`.');
    stale = true;
  }
  if (stale) process.exit(1);
  console.log('index.html and sw.js match the sources');
  process.exit(0);
}

writeFileSync(outUrl, html);
if (swSource !== swExpected) writeFileSync(swUrl, swExpected);

const kb = (n) => `${(n / 1024).toFixed(1)} kB`;
console.log(`map.svg      ${kb(statSync(mapUrl).size)}`);
console.log(`areas        ${plan.areas.length} labels from map.svg`);
console.log(`styles.css   ${kb(statSync(cssUrl).size)}`);
for (const item of MODULES) console.log(`${item.label.padEnd(18)} ${kb(statSync(new URL(item.path, here)).size)}`);
console.log(`app.js       ${kb(statSync(jsUrl).size)}`);
console.log(`index.html   ${kb(statSync(outUrl).size)} · one file, no requests`);
console.log(`sw.js        ${cacheName}`);
