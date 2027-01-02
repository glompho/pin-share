import assert from 'node:assert/strict';
import test from 'node:test';

import { buildPoster, escapeXml, posterFileName } from '../src/poster.mjs';

const mapSvg =
  '<svg viewBox="0 0 100 160"><defs><style>@font-face{font-family:Excalifont}</style></defs><path d="M0 0L100 160" stroke="#141517"/><text x="20" y="20">slab</text></svg>';

/** @type {{ id: string, name: string, polygon: [number, number][] }[]} */
const regions = [
  {
    id: 'front-slab',
    name: 'front slab',
    polygon: [
      [0, 0],
      [0.5, 0],
      [0.5, 1],
      [0, 1],
    ],
  },
  {
    id: 'back-board',
    name: 'back board',
    polygon: [
      [0.5, 0],
      [1, 0],
      [1, 1],
      [0.5, 1],
    ],
  },
];

const pins = [
  {
    x: 0.25,
    y: 0.25,
    colour: 'irn-bru',
    number: '24',
    caption: 'Nice & crimpy <move>',
    personalNote: 'Secret local beta',
  },
  { x: 0.75, y: 0.75, colour: null, number: '', caption: 'Open floor day' },
];

/** @type {import('../src/poster.mjs').PosterInput} */
const posterBase = {
  title: '',
  meta: '',
  pins,
  mapSvg,
  regions,
  map: { w: 100, h: 160 },
};

/**
 * @param {Partial<import('../src/poster.mjs').PosterInput>} [overrides]
 * @returns {import('../src/poster.mjs').PosterInput}
 */
const posterInput = (overrides = {}) => ({ ...posterBase, ...overrides });

test('escapeXml escapes markup characters', () => {
  assert.equal(escapeXml('a & b <c> "d" \'e\''), 'a &amp; b &lt;c&gt; &quot;d&quot; &apos;e&apos;');
});

test('posterFileName makes a safe slug and falls back when empty', () => {
  assert.equal(posterFileName('Sunday project', 'png'), 'works-pins-sunday-project.png');
  assert.equal(posterFileName('Sunday project', 'png', false), 'works-pins-sunday-project-map.png');
  assert.equal(posterFileName('  Café & “crimps”  ', 'svg'), 'works-pins-cafe-crimps.svg');
  assert.equal(posterFileName('😀', 'png'), 'works-pins-collection.png');
  assert.equal(posterFileName('x'.repeat(80), 'png').length, 'works-pins-'.length + 60 + '.png'.length);
});

test('buildPoster lays out the white plan, pins, title, date and note list', () => {
  const poster = buildPoster(
    posterInput({
      title: 'Sunday & <projects>',
      meta: '2 pins · Made 28 December 2026',
      wallGrid: null,
    }),
  );

  assert.equal(poster.width, 1400);
  assert.ok(poster.height >= 1260);
  assert.match(poster.svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="1400"/);
  assert.match(poster.svg, /<rect width="1400" height="\d+" fill="#ffffff"\/>/);
  assert.match(poster.svg, /Sunday &amp; &lt;projects&gt;/);
  assert.match(poster.svg, /2 pins · Made 28 December 2026/);
  assert.match(poster.svg, /M0 0L100 160/);
  assert.match(poster.svg, /@font-face\{font-family:Excalifont\}/);
  assert.match(poster.svg, /poster-irn-bru/);
  assert.match(poster.svg, />24<\/text>/);
  assert.match(poster.svg, />01<\/text>/);
  assert.match(poster.svg, />02<\/text>/);
  assert.match(poster.svg, /Irn Bru 24/);
  assert.match(poster.svg, /Off-piste/);
  assert.match(poster.svg, /FRONT SLAB/);
  assert.match(poster.svg, /BACK BOARD/);
  assert.match(poster.svg, /Nice &amp; crimpy &lt;move&gt;/);
  assert.match(poster.svg, /Open floor day/);
  assert.match(poster.svg, /PINNED PROBLEMS/);
  assert.match(poster.svg, /glompho\.github\.io\/pin-share/);
  assert.doesNotMatch(poster.svg, /Secret local beta/);
});

test('buildPoster without notes is just the map with pins and no header, footer or sidebar', () => {
  const plain = buildPoster(
    posterInput({
      title: 'Sunday & <projects>',
      meta: '2 pins · Made 28 December 2026',
      withNotes: false,
    }),
  );

  assert.ok(plain.width > 900 && plain.width < 1000);
  assert.ok(plain.height > plain.width);
  assert.match(plain.svg, /<rect width="\d+" height="\d+" fill="#ffffff"\/>/);
  assert.match(plain.svg, /M0 0L100 160/);
  assert.match(plain.svg, /poster-irn-bru/);
  assert.match(plain.svg, />24<\/text>/);
  assert.doesNotMatch(
    plain.svg,
    /PINNED PROBLEMS|WORKS PINS|THE CLIMBING WORKS|Sunday|Made 28 December|Nice|Open floor|Secret local beta|pinned problem|poster-title/,
  );
});

test('the poster carries a QR code only when it has a footer', () => {
  const poster = buildPoster(
    posterInput({
      title: 'Sunday project',
      meta: '2 pins',
      link: 'https://glompho.github.io/pin-share/#u=1234,5678,24,Nice',
    }),
  );
  assert.match(poster.svg, /shape-rendering="crispEdges"/);
  assert.match(poster.svg, /SCAN TO OPEN/);

  const plain = buildPoster(
    posterInput({
      title: 'Sunday project',
      meta: '2 pins',
      withNotes: false,
      link: 'https://glompho.github.io/pin-share/#u=1234,5678,24,Nice',
    }),
  );
  assert.doesNotMatch(plain.svg, /shape-rendering="crispEdges"|SCAN TO OPEN/);
});

test('buildPoster respects hidden labels and the current pin display mode', () => {
  const hidden = buildPoster(
    posterInput({
      title: 'Quiet board',
      meta: '1 pin',
      pins: [pins[0]],
      labels: false,
      pinMode: 'dot',
    }),
  );
  assert.match(hidden.svg, /poster-map--labels-off/);
  assert.match(hidden.svg, /\.poster-map--labels-off text\{opacity:0\}/);
  assert.doesNotMatch(hidden.svg, /<line x1="[^"]+" y1="[^"]+" x2="[^"]+" y2="[^"]+" stroke="#e2661f"/);
  assert.match(hidden.svg, /stroke="#141517" stroke-width="2.2"/);

  const tiny = buildPoster(
    posterInput({
      title: 'Quiet board',
      meta: '1 pin',
      pins: [pins[0]],
      pinMode: 'tiny',
    }),
  );
  assert.match(tiny.svg, /stroke-width="1.8"/);
});

test('buildPoster handles an empty collection and grows for a long list', () => {
  const empty = buildPoster(
    posterInput({
      title: 'New collection',
      meta: '0 pins',
      pins: [],
    }),
  );
  assert.match(empty.svg, /No pins yet\./);
  assert.match(empty.svg, />0 pins</);

  const many = Array.from({ length: 14 }, (_, index) => ({
    x: 0.1 + (index % 5) * 0.18,
    y: 0.1 + Math.floor(index / 5) * 0.2,
    colour: 'green',
    number: String(index + 1),
    caption: 'A long session note that needs a couple of lines on the poster because it keeps going',
  }));
  const tall = buildPoster(
    posterInput({
      title: 'Big session',
      meta: '14 pins',
      pins: many,
    }),
  );
  assert.ok(tall.height > empty.height);
  assert.match(tall.svg, />14<\/text>/);
});
