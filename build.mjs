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
import { readFileSync, statSync, writeFileSync } from 'node:fs';

const here = new URL('.', import.meta.url);
const templateUrl = new URL('src/index.template.html', here);
const cssUrl = new URL('src/styles.css', here);
const jsUrl = new URL('src/app.js', here);
const boardUrl = new URL('src/board.mjs', here);
const storeUrl = new URL('src/store.mjs', here);
const mapUrl = new URL('src/map.svg', here);
const outUrl = new URL('index.html', here);

const template = readFileSync(templateUrl, 'utf8');
const css = readFileSync(cssUrl, 'utf8');
const js = readFileSync(jsUrl, 'utf8');
const board = readFileSync(boardUrl, 'utf8');
const store = readFileSync(storeUrl, 'utf8');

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

const IDENTITY = [1, 0, 0, 1, 0, 0];
const numbersIn = (text) => (text.match(/-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?/g) || []).map(Number);
const num = (value, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};
const attrOf = (attrs, name) => {
  const m = new RegExp(`${name}\\s*=\\s*"([^"]*)"`).exec(attrs);
  return m ? m[1] : '';
};
const round4 = (value) => Number(value.toFixed(4));

function multiply(a, b) {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

function transformMatrix(text) {
  let m = IDENTITY.slice();
  for (const [, kind, argText] of text.matchAll(/([a-zA-Z]+)\(([^)]*)\)/g)) {
    const n = numbersIn(argText);
    if (kind === 'translate') {
      m = multiply(m, [1, 0, 0, 1, n[0] || 0, n[1] || 0]);
    } else if (kind === 'scale') {
      m = multiply(m, [n[0] ?? 1, 0, 0, n[1] ?? n[0] ?? 1, 0, 0]);
    } else if (kind === 'rotate') {
      const angle = ((n[0] || 0) * Math.PI) / 180;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const cx = n[1] || 0;
      const cy = n[2] || 0;
      m = multiply(m, [cos, sin, -sin, cos, cx - cos * cx + sin * cy, cy - sin * cx - cos * cy]);
    } else if (kind === 'matrix' && n.length >= 6) {
      m = multiply(m, n.slice(0, 6));
    }
  }
  return m;
}

const applyMatrix = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/* Each area name is a <g transform="translate … rotate …"> holding one or more
   <text> lines. The label's anchor is the mean of its line anchors, mapped
   through the group transform. Multi-line names (back slab) join with spaces;
   blank padding lines carry no ink and are ignored entirely. */
function readAreaLabels(source) {
  const viewBox = /viewBox="([^"]+)"/.exec(source);
  const box = viewBox
    ? viewBox[1]
        .trim()
        .split(/[\s,]+/)
        .map(Number)
    : [];
  const vx = Number.isFinite(box[0]) ? box[0] : 0;
  const vy = Number.isFinite(box[1]) ? box[1] : 0;
  const vw = box[2];
  const vh = box[3];
  if (!vw || !vh) throw new Error('map.svg needs a viewBox with a width and height');

  const tag = /<(\/?)([a-zA-Z][\w:.-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
  const stack = [];
  const areas = [];
  for (let m = tag.exec(source); m; m = tag.exec(source)) {
    const closing = m[1] === '/';
    const name = m[2].toLowerCase();
    const attrs = m[3] || '';

    if (closing) {
      if (name !== 'g') continue;
      const group = stack.pop();
      const lines = group ? group.lines.filter((line) => line.text) : [];
      if (!lines.length) continue;
      const meanX = lines.reduce((sum, line) => sum + line.x, 0) / lines.length;
      const meanY = lines.reduce((sum, line) => sum + line.y, 0) / lines.length;
      const [x, y] = applyMatrix(group.matrix, meanX, meanY);
      areas.push({
        name: lines.map((line) => line.text).join(' '),
        x: round4((x - vx) / vw),
        y: round4((y - vy) / vh),
      });
      continue;
    }

    if (name === 'g') {
      const parent = stack.length ? stack[stack.length - 1].matrix : IDENTITY;
      stack.push({ matrix: multiply(parent, transformMatrix(attrOf(attrs, 'transform'))), lines: [] });
    } else if (name === 'text') {
      const start = tag.lastIndex;
      const end = source.indexOf('</text>', start);
      if (end < 0) continue;
      const text = source
        .slice(start, end)
        .replace(/<[^>]+>/g, '')
        .trim();
      const host = stack[stack.length - 1];
      if (host) host.lines.push({ x: num(attrOf(attrs, 'x')), y: num(attrOf(attrs, 'y')), text });
      tag.lastIndex = end + '</text>'.length;
    }
  }

  areas.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return { w: vw, h: vh, areas };
}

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
for (const token of ['/*BOARD*/', '/*STORE*/', MAP_PLACEHOLDER, AREAS_PLACEHOLDER]) {
  if (!js.includes(token)) throw new Error(`app.js is missing the ${token} placeholder`);
}

/* The page is a classic script, so strip the ES modules' imports and `export`
   keywords and inline them inside the app IIFE. Node imports the same files
   with both intact. `store.mjs` follows `board.mjs`, so its imports resolve to
   the copies already in scope. */
const asInlineModule = (source) =>
  source
    .replace(/^import[^\r\n]*;[ \t]*\r?\n?/gm, '')
    .replace(/^export\s+(?=(?:const|let|var|function|class|async)\b)/gm, '');
const boardSource = asInlineModule(board);
const storeSource = asInlineModule(store);
if (!boardSource.includes('readBoard') || !boardSource.includes('COLOURS')) {
  throw new Error('src/board.mjs is missing its expected exports');
}
if (!storeSource.includes('readCollections') || /^\s*(?:import|export)\b/m.test(storeSource)) {
  throw new Error('src/store.mjs did not inline cleanly');
}

/* Pass each replacement as a function: a raw string would let `$&`, `$'`
   and friends inside the inlined source be read as replacement patterns. */
const script = js
  .replace('/*BOARD*/', () => boardSource)
  .replace('/*STORE*/', () => storeSource)
  .replace(MAP_PLACEHOLDER, () => mapDims)
  .replace(AREAS_PLACEHOLDER, () => areaTable);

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

if (process.argv.includes('--check')) {
  let existing = '';
  try {
    existing = readFileSync(outUrl, 'utf8');
  } catch {
    /* a missing index.html is out of date too */
  }
  if (withoutEol(existing) !== withoutEol(html)) {
    console.error('index.html is out of date — run `node build.mjs`.');
    process.exit(1);
  }
  console.log('index.html matches the sources');
  process.exit(0);
}

writeFileSync(outUrl, html);

const kb = (n) => `${(n / 1024).toFixed(1)} kB`;
console.log(`map.svg      ${kb(statSync(mapUrl).size)}`);
console.log(`areas        ${plan.areas.length} labels from map.svg`);
console.log(`styles.css   ${kb(statSync(cssUrl).size)}`);
console.log(`board.mjs    ${kb(statSync(boardUrl).size)}`);
console.log(`store.mjs    ${kb(statSync(storeUrl).size)}`);
console.log(`app.js       ${kb(statSync(jsUrl).size)}`);
console.log(`index.html   ${kb(statSync(outUrl).size)} · one file, no requests`);
