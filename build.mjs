/**
 * Builds the single-file page: index.html = template + styles + bundled script +
 * the hand-drawn plan.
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
 * Edit `src/index.template.html` (markup), `src/styles.css` and the modules
 * under `src/`. Never hand-edit `index.html` or the cache name in `sw.js`: both
 * are generated from those sources.
 */
import { createHash } from 'node:crypto';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build as esbuild } from 'esbuild';
import { readAreaLabels } from './src/svg-plan.mjs';

const here = new URL('.', import.meta.url);
const templateUrl = new URL('src/index.template.html', here);
const STYLE_FILES = [
  'src/styles/tokens.css',
  'src/styles/base.css',
  'src/styles/card.css',
  'src/styles/panels.css',
  'src/styles/map.css',
  'src/styles/card-list.css',
  'src/styles/collections.css',
  'src/styles/chrome.css',
  'src/styles/picking.css',
  'src/styles/dialogs.css',
  'src/styles/responsive.css',
];
const jsUrl = new URL('src/app.js', here);
const planDataUrl = new URL('src/plan-data.mjs', here);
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
const css = STYLE_FILES.map((file) => readFileSync(new URL(file, here), 'utf8')).join('');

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
if (!inkMatch) throw new Error('src/styles/tokens.css has no --ink token to draw the plan in');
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

/* The plan dimensions and area table live in a real module so the browser
   bundle and unit tests can import them; esbuild gets the generated copy. */
const MAP_PLACEHOLDER = '/*MAP_DIMS*/ { w: 1, h: 1 }';
const AREAS_PLACEHOLDER = '/*AREAS_TABLE*/ []';
const planDataSource = readFileSync(planDataUrl, 'utf8');
for (const token of [MAP_PLACEHOLDER, AREAS_PLACEHOLDER]) {
  if (!planDataSource.includes(token)) throw new Error(`src/plan-data.mjs is missing the ${token} placeholder`);
}
const generatedPlanData = planDataSource
  .replace(MAP_PLACEHOLDER, () => mapDims)
  .replace(AREAS_PLACEHOLDER, () => areaTable);

const planDataPlugin = {
  name: 'plan-data',
  setup(pluginBuild) {
    pluginBuild.onLoad({ filter: /[\\/]plan-data\.mjs$/ }, () => ({ contents: generatedPlanData, loader: 'js' }));
  },
};

const bundle = await esbuild({
  entryPoints: [fileURLToPath(jsUrl)],
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  target: ['es2022'],
  plugins: [planDataPlugin],
  legalComments: 'none',
  logLevel: 'silent',
});
const rawScript = bundle.outputFiles[0]?.text;
if (!rawScript) throw new Error('esbuild produced no script output');
if (/<\/script/i.test(rawScript)) throw new Error('the bundled script contains a closing script tag');
const script = EOL === '\r\n' ? rawScript.replace(/\r?\n/g, '\r\n') : rawScript.replace(/\r\n/g, '\n');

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
const cssBytes = STYLE_FILES.reduce((sum, file) => sum + statSync(new URL(file, here)).size, 0);
console.log(`styles       ${kb(cssBytes)} from ${STYLE_FILES.length} files`);
console.log(`script       ${kb(Buffer.byteLength(script))} from src/app.js + modules`);
console.log(`index.html   ${kb(statSync(outUrl).size)} · one file, no requests`);
console.log(`sw.js        ${cacheName}`);
