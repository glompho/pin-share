/**
 * Builds the single-file page: index.html = template + styles + bundled script +
 * the hand-drawn plan.
 *
 *   node scripts/build.mjs
 *
 * Everything is inlined rather than linked so the page is one portable file —
 * no server, no assets, no build step for whoever receives it. The SVG already
 * carries the Excalifont as a data URI, so the headings and the plan labels
 * share one embedded font.
 *
 * The map's own <text> labels are read here for the label anchors and label
 * validation; the sidecar region table supplies the plan regions and names.
 *
 * Edit the sources under `src/`. Never hand-edit `index.html` or the cache name
 * in `sw.js`: both are generated from those sources.
 */
import { createHash } from 'node:crypto';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as esbuild } from 'esbuild';
import { validateRegions } from '../src/regions.mjs';
import { readAreaLabels } from '../src/svg-plan.mjs';

const DEFAULT_ROOT = fileURLToPath(new URL('..', import.meta.url));

/* The hosted shell caches these files beside index.html. */
export const SHELL_ASSETS = [
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
];

export const STYLE_FILES = [
  'src/styles/base.css',
  'src/styles/card.css',
  'src/styles/map.css',
  'src/styles/collections.css',
  'src/styles/shell.css',
];

const MAP_PLACEHOLDER = '/*MAP_DIMS*/ { w: 1, h: 1 }';
const REGIONS_PLACEHOLDER = '/*REGIONS_TABLE*/ []';
const CACHE_LINE = /^const CACHE = '[^']*';$/m;

/**
 * @param {string} text
 * @returns {string}
 */
const withoutEol = (text) => text.replace(/\r\n/g, '\n');

/**
 * @param {string} value
 * @returns {string}
 */
const escapeHtml = (value) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Read and assemble the site from a project root. Pure apart from reading the
 * project files and running esbuild; writes nothing.
 *
 * @param {string} [root]
 * @returns {Promise<{
 *   html: string,
 *   swExpected: string,
 *   cacheName: string,
 *   plan: {
 *     w: number,
 *     h: number,
 *     areas: { name: string, x: number, y: number }[],
 *     regions: import('../src/regions.mjs').PlanRegion[],
 *   },
 *   scriptBytes: number,
 *   cssBytes: number,
 *   indexPath: string,
 *   swPath: string,
 * }>}
 */
export async function generateSite(root = DEFAULT_ROOT) {
  /**
   * @param {string} relative
   * @returns {string}
   */
  const pathOf = (relative) => join(root, relative);
  const template = readFileSync(pathOf('src/index.template.html'), 'utf8');
  /** @type {Record<string, string>} */
  const copy = JSON.parse(readFileSync(pathOf('src/copy/en.json'), 'utf8'));
  for (const [key, value] of Object.entries(copy)) {
    if (typeof value !== 'string' || value.trim() === '') {
      throw new Error(`src/copy/en.json: ${key} must be a non-empty string`);
    }
  }
  const missingCopy = new Set();
  const templateWithCopy = template.replace(/\{\{([A-Za-z0-9_.-]+)\}\}/g, (_, key) => {
    if (!Object.hasOwn(copy, key)) {
      missingCopy.add(key);
      return '';
    }
    return escapeHtml(copy[key]);
  });
  if (missingCopy.size) {
    throw new Error(`index.template.html uses missing copy keys: ${[...missingCopy].join(', ')}`);
  }
  const css = STYLE_FILES.map((file) => readFileSync(pathOf(file), 'utf8')).join('');

  let svg = readFileSync(pathOf('src/map.svg'), 'utf8')
    .replace(/^<\?xml[\s\S]*?\?>\s*/, '')
    .replace(/<!DOCTYPE[\s\S]*?>\s*/, '')
    .trim();

  if (!svg.startsWith('<svg')) throw new Error('map.svg did not start with an <svg> element');
  svg = svg.replace(/^<svg\b/, '<svg aria-hidden="true" focusable="false"');

  /* The plan is drawn in ink, and the palette decides which ink: read it from the
     stylesheet so the drawing and the controls around it cannot drift apart.
     Excalidraw exports the same #1e1e1e for every stroke and label. */
  const inkMatch = /--ink:\s*(#[0-9a-fA-F]{3,8})/.exec(css);
  if (!inkMatch) throw new Error('src/styles/base.css has no --ink token to draw the plan in');
  svg = svg.replace(/#1e1e1e/gi, inkMatch[1]);

  /* ------------------------------------------------------- the plan's labels --- */

  const labels = readAreaLabels(svg);
  if (!labels.areas.length) throw new Error('map.svg contains no area labels');
  /** @type {import('../src/regions.mjs').PlanRegion[]} */
  const regions = JSON.parse(readFileSync(pathOf('src/plan-regions.json'), 'utf8'));
  const regionErrors = validateRegions(
    regions,
    labels.areas.map((area) => area.name),
  );
  if (regionErrors.length) throw new Error(`src/plan-regions.json: ${regionErrors[0]}`);
  const plan = { ...labels, regions };

  const mapDims = `{ w: ${plan.w}, h: ${plan.h} }`;
  /* The generated lines are the only ones this file writes, so they take their
     newline from the template. Git hands out CRLF on a Windows checkout, and
     hard-coding `\n` here left the page with mixed endings, which made
     `--check` fail on exactly the checkouts it is meant to guard. */
  const EOL = template.includes('\r\n') ? '\r\n' : '\n';
  const regionTable = ['[', ...regions.map((region) => `    ${JSON.stringify(region)},`), '  ]'].join(EOL);

  for (const marker of ['<!--MAP-->', '<!--STYLES-->', '<!--SCRIPT-->']) {
    if (!template.includes(marker)) throw new Error(`template is missing the ${marker} placeholder`);
  }

  /* The plan dimensions and region table live in a real module so the browser
     bundle and unit tests can import them; esbuild gets the generated copy. */
  const planDataSource = readFileSync(pathOf('src/plan-data.mjs'), 'utf8');
  for (const token of [MAP_PLACEHOLDER, REGIONS_PLACEHOLDER]) {
    if (!planDataSource.includes(token)) throw new Error(`src/plan-data.mjs is missing the ${token} placeholder`);
  }
  const generatedPlanData = planDataSource
    .replace(MAP_PLACEHOLDER, () => mapDims)
    .replace(REGIONS_PLACEHOLDER, () => regionTable);

  const planDataPlugin = {
    name: 'plan-data',
    /** @param {import('esbuild').PluginBuild} pluginBuild */
    setup(pluginBuild) {
      pluginBuild.onLoad({ filter: /[\\/]plan-data\.mjs$/ }, () => ({ contents: generatedPlanData, loader: 'js' }));
    },
  };

  const bundle = await esbuild({
    entryPoints: [pathOf('src/app.js')],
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

  const html = templateWithCopy
    .replace('<!--MAP-->', () => svg)
    .replace('<!--STYLES-->', () => css)
    .replace('<!--SCRIPT-->', () => script);

  const external = /<script[^>]+src=|<link[^>]+href=["'](?!data:)|@import|url\((?!["']?data:)/;
  if (external.test(html.replace(/<!--[\s\S]*?-->/g, ''))) {
    throw new Error('the built page still references an external asset');
  }

  /* The service worker cache is named after the shell it holds, so changing the
     page, manifest or icons gives the next deploy a fresh cache without anyone
     remembering to bump a version string. */
  const shellHash = createHash('sha256').update(withoutEol(html));
  for (const file of SHELL_ASSETS) {
    shellHash.update(`\0${file}\0`);
    shellHash.update(readFileSync(pathOf(file)));
  }
  const cacheName = `pinboard-shell-${shellHash.digest('hex').slice(0, 10)}`;
  const swSource = readFileSync(pathOf('sw.js'), 'utf8');
  if (!CACHE_LINE.test(swSource)) throw new Error('sw.js is missing its `const CACHE = ...` line');
  const swExpected = swSource.replace(CACHE_LINE, () => `const CACHE = '${cacheName}';`);

  return {
    html,
    swExpected,
    cacheName,
    plan,
    scriptBytes: Buffer.byteLength(script),
    cssBytes: STYLE_FILES.reduce((sum, file) => sum + statSync(pathOf(file)).size, 0),
    indexPath: pathOf('index.html'),
    swPath: pathOf('sw.js'),
  };
}

/**
 * @param {string} path
 * @returns {string}
 */
function readIfExists(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return '';
  }
}

async function main() {
  const site = await generateSite();

  if (process.argv.includes('--check')) {
    let stale = false;
    if (withoutEol(readIfExists(site.indexPath)) !== withoutEol(site.html)) {
      console.error('index.html is out of date — run `npm run build`.');
      stale = true;
    }
    if (withoutEol(readIfExists(site.swPath)) !== withoutEol(site.swExpected)) {
      console.error('sw.js cache name is out of date — run `npm run build`.');
      stale = true;
    }
    if (stale) {
      process.exitCode = 1;
      return;
    }
    console.log('index.html and sw.js match the sources');
    return;
  }

  writeFileSync(site.indexPath, site.html);
  if (readFileSync(site.swPath, 'utf8') !== site.swExpected) writeFileSync(site.swPath, site.swExpected);

  /**
   * @param {number} n
   * @returns {string}
   */
  const kb = (n) => `${(n / 1024).toFixed(1)} kB`;
  console.log(`map.svg      ${kb(statSync(join(DEFAULT_ROOT, 'src/map.svg')).size)}`);
  console.log(`areas        ${site.plan.areas.length} labels from map.svg`);
  console.log(`regions      ${site.plan.regions.length} polygons from plan-regions.json`);
  console.log(`styles       ${kb(site.cssBytes)} from ${STYLE_FILES.length} files`);
  console.log(`script       ${kb(site.scriptBytes)} from src/app.js + modules`);
  console.log(`index.html   ${kb(statSync(site.indexPath).size)} · one file, no requests`);
  console.log(`sw.js        ${site.cacheName}`);
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
