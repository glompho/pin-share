import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { generateSite, SHELL_ASSETS, STYLE_FILES } from '../scripts/build.mjs';

const template =
  '<!doctype html><html><head><style><!--STYLES--></style></head><body><!--MAP--><script><!--SCRIPT--></script></body></html>';
const planData = `export const MAP = /*MAP_DIMS*/ { w: 1, h: 1 };
export const REGIONS = /*REGIONS_TABLE*/ [];
`;
const roomRegion = [
  {
    id: 'room',
    name: 'Room',
    polygon: [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
  },
];
const mapSvg = '<svg viewBox="0 0 100 100"><g><text x="50" y="50">Room</text></g></svg>';
const swJs = "const CACHE = 'pinboard-shell-old';\nconst CACHE_PREFIX = 'pinboard-shell-';\n";

/** @returns {string} */
function makeFixture() {
  const root = mkdtempSync(join(tmpdir(), 'pin-share-build-'));
  /**
   * @param {string} relative
   * @param {string} content
   * @returns {void}
   */
  const write = (relative, content) => {
    mkdirSync(join(root, relative, '..'), { recursive: true });
    writeFileSync(join(root, relative), content);
  };
  write('package.json', '{"type":"module"}');
  write('src/index.template.html', template);
  write('src/copy/en.json', '{}');
  write(STYLE_FILES[0], ':root { --ink: #112233; }\n');
  for (const file of STYLE_FILES.slice(1)) write(file, '');
  write('src/plan-data.mjs', planData);
  write('src/plan-regions.json', JSON.stringify(roomRegion));
  write('src/map.svg', mapSvg);
  write('src/app.js', "import { MAP, REGIONS } from './plan-data.mjs';\nconsole.log(MAP.w, REGIONS.length);\n");
  write('sw.js', swJs);
  write('manifest.webmanifest', '{}');
  for (const file of SHELL_ASSETS.filter((file) => file.endsWith('.png'))) write(file, 'png');
  return root;
}

/**
 * @param {import('node:test').TestContext} t
 * @returns {string}
 */
function fixture(t) {
  const root = makeFixture();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test('generateSite assembles the page and derives the shell cache name', async (t) => {
  const root = fixture(t);
  const site = await generateSite(root);
  assert.match(site.html, /Room/);
  assert.doesNotMatch(site.html, /<!--MAP-->|<!--STYLES-->|<!--SCRIPT-->/);
  assert.match(site.cacheName, /^pinboard-shell-[0-9a-f]{10}$/);
  assert.match(site.swExpected, new RegExp(`const CACHE = '${site.cacheName}';`));
  assert.deepEqual(site.plan.areas, [{ name: 'Room', x: 0.5, y: 0.5 }]);
  assert.deepEqual(site.plan.regions, roomRegion);
});

test('generateSite fills template copy placeholders and escapes them', async (t) => {
  const root = fixture(t);
  writeFileSync(join(root, 'src/copy/en.json'), JSON.stringify({ greeting: 'Move & <pin>' }));
  writeFileSync(
    join(root, 'src/index.template.html'),
    template.replace('<body>', '<body><p title="{{greeting}}">{{greeting}}</p>'),
  );
  const site = await generateSite(root);
  assert.match(site.html, /<p title="Move &amp; &lt;pin&gt;">Move &amp; &lt;pin&gt;<\/p>/);
});

test('generateSite rejects missing copy keys', async (t) => {
  const root = fixture(t);
  writeFileSync(join(root, 'src/index.template.html'), template.replace('<body>', '<body><p>{{missing.key}}</p>'));
  await assert.rejects(generateSite(root), /missing copy keys: missing\.key/);
});

test('generateSite rejects an invalid region table', async (t) => {
  const root = fixture(t);
  writeFileSync(join(root, 'src/plan-regions.json'), '[]');
  await assert.rejects(generateSite(root), /plan-regions\.json: missing region for map label "Room"/);
});

test('generateSite rejects missing template placeholders', async (t) => {
  const root = fixture(t);
  writeFileSync(join(root, 'src/index.template.html'), template.replace('<!--SCRIPT-->', ''));
  await assert.rejects(generateSite(root), /template is missing the <!--SCRIPT--> placeholder/);
});

test('generateSite rejects missing plan-data placeholders', async (t) => {
  const root = fixture(t);
  writeFileSync(join(root, 'src/plan-data.mjs'), 'export const MAP = { w: 1, h: 1 };\n');
  await assert.rejects(generateSite(root), /plan-data\.mjs is missing the/);
});

test('generateSite rejects styles without an ink token', async (t) => {
  const root = fixture(t);
  writeFileSync(join(root, STYLE_FILES[0]), ':root { --paper: #fff; }\n');
  await assert.rejects(generateSite(root), /no --ink token/);
});

test('generateSite rejects map SVGs without a viewBox or area labels', async (t) => {
  const root = fixture(t);
  writeFileSync(join(root, 'src/map.svg'), '<svg><g><text x="1" y="1">Room</text></g></svg>');
  await assert.rejects(generateSite(root), /viewBox/);
  writeFileSync(join(root, 'src/map.svg'), '<svg viewBox="0 0 100 100"></svg>');
  await assert.rejects(generateSite(root), /no area labels/);
});

test('generateSite rejects external assets in the styles', async (t) => {
  const root = fixture(t);
  writeFileSync(join(root, STYLE_FILES[1]), '@import url("https://example.com/x.css");\n');
  await assert.rejects(generateSite(root), /external asset/);
});

test('generateSite rejects an sw.js without a cache line', async (t) => {
  const root = fixture(t);
  writeFileSync(join(root, 'sw.js'), 'self.addEventListener("install", () => {});\n');
  await assert.rejects(generateSite(root), /const CACHE/);
});
