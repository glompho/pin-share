import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { NON_CLIMBING_LABELS, pointInPolygon, polygonArea, regionAt, validateRegions } from '../src/regions.mjs';
import { readAreaLabels } from '../src/svg-plan.mjs';

/** @type {[number, number][]} */
const square = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
/** @type {[number, number][]} */
const left = [
  [0, 0],
  [0.5, 0],
  [0.5, 1],
  [0, 1],
];
/** @type {[number, number][]} */
const right = [
  [0.5, 0],
  [1, 0],
  [1, 1],
  [0.5, 1],
];

test('pointInPolygon treats interior and boundary points as inside', () => {
  assert.equal(pointInPolygon(0.5, 0.5, square), true);
  assert.equal(pointInPolygon(0, 0.5, square), true);
  assert.equal(pointInPolygon(0.5, 0, square), true);
  assert.equal(pointInPolygon(1.5, 0.5, square), false);
  assert.equal(pointInPolygon(0.5, 0.5, []), false);
});

test('regionAt finds the containing region and falls back to the nearest edge', () => {
  /** @type {import('../src/regions.mjs').PlanRegion[]} */
  const regions = [
    { id: 'left', name: 'Left', polygon: left },
    { id: 'right', name: 'Right', polygon: right },
  ];
  assert.equal(regionAt(regions, 0.25, 0.5)?.id, 'left');
  assert.equal(regionAt(regions, 0.75, 0.5)?.id, 'right');
  assert.equal(regionAt(regions, 1.2, 0.5)?.id, 'right');
  assert.equal(regionAt([], 0.5, 0.5), null);
});

test('polygonArea measures simple polygons', () => {
  assert.equal(polygonArea(square), 1);
  assert.equal(polygonArea(left), 0.5);
});

test('validateRegions checks names, structure, bounds and tiling', () => {
  const labels = ['left', 'right'];
  assert.deepEqual(
    validateRegions(
      [
        { id: 'left', name: 'left', polygon: left },
        { id: 'right', name: 'right', polygon: right },
      ],
      labels,
    ),
    [],
  );
  assert.match(validateRegions(null, labels)[0], /must be an array/);
  assert.match(validateRegions([null], labels)[0], /not an object/);
  const bad = validateRegions(
    [
      { id: 'x', name: 'left', polygon: [[0, 0]] },
      { id: 'x', name: 'left', polygon: square },
      {
        id: '',
        name: 'wrong',
        polygon: [
          [0, 0],
          [2, 0],
          [0, 1],
        ],
      },
      { id: 'right', name: 'right', polygon: right },
    ],
    ['left', 'right', 'missing-label'],
  );
  assert.ok(bad.some((error) => /duplicate region id/.test(error)));
  assert.ok(bad.some((error) => /duplicate region name/.test(error)));
  assert.ok(bad.some((error) => /at least 3 points/.test(error)));
  assert.ok(bad.some((error) => /outside 0..1/.test(error)));
  assert.ok(bad.some((error) => /missing region/.test(error)));
  assert.ok(bad.some((error) => /not a climbing map label/.test(error)));

  const overlapping = validateRegions(
    [
      { id: 'a', name: 'left', polygon: square },
      { id: 'b', name: 'right', polygon: right },
    ],
    labels,
  );
  assert.ok(overlapping.some((error) => /overlap/.test(error)));

  const gap = validateRegions(
    [
      {
        id: 'a',
        name: 'left',
        polygon: [
          [0, 0],
          [0.4, 0],
          [0.4, 1],
          [0, 1],
        ],
      },
      { id: 'b', name: 'right', polygon: right },
    ],
    labels,
  );
  assert.ok(gap.some((error) => /uncovered gap/.test(error)));
  assert.ok(gap.some((error) => /cover 0\./.test(error)));
  assert.match(
    validateRegions(
      [
        {
          id: 'zero',
          name: 'left',
          polygon: [
            [0, 0],
            [0.5, 0],
          ],
        },
      ],
      labels,
    ).join(' '),
    /at least 3 points/,
  );
  assert.match(
    validateRegions(
      [
        {
          id: 'zero',
          name: 'left',
          polygon: [
            [0, 0],
            [1, 0],
            [2, 0],
          ],
        },
      ],
      labels,
    ).join(' '),
    /outside 0..1/,
  );
  assert.match(
    validateRegions(
      [
        {
          id: 'zero',
          name: 'left',
          polygon: [
            [0, 0],
            [0.5, 0.5],
            [1, 1],
          ],
        },
      ],
      labels,
    ).join(' '),
    /zero area|missing region/,
  );
});

test('the checked-in region table matches map.svg and tiles the whole plan', () => {
  const svg = readFileSync(new URL('../src/map.svg', import.meta.url), 'utf8');
  const labels = readAreaLabels(svg).areas.map((area) => area.name);
  /** @type {import('../src/regions.mjs').PlanRegion[]} */
  const regions = JSON.parse(readFileSync(new URL('../src/plan-regions.json', import.meta.url), 'utf8'));
  assert.deepEqual(validateRegions(regions, labels), []);
  assert.equal(regions.length, labels.length - NON_CLIMBING_LABELS.size);
  for (const excluded of NON_CLIMBING_LABELS) {
    assert.equal(
      regions.some((region) => region.name === excluded),
      false,
      excluded,
    );
  }
  assert.equal(new Set(regions.map((region) => region.id)).size, regions.length);
  assert.ok(regions.every((region) => region.polygon.length >= 3));
});
