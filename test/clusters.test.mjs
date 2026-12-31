import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CLUSTER_DISTANCE,
  clusterAriaLabel,
  clusterPins,
  formatClusterGroups,
  orderClusterIndices,
} from '../src/clusters.mjs';

/** @param {number} x @param {number} y @param {string|null} colour @param {string} number */
const pin = (x, y, colour, number) => ({ x, y, colour, number, caption: '' });

test('clusterPins groups spots closer than the screen threshold', () => {
  const pins = [
    pin(0.0, 0.0, 'green', '1'),
    pin(0.03, 0.0, 'green', '2'),
    pin(0.06, 0.0, 'green', '3'),
    pin(0.2, 0.0, 'red', '4'),
  ];
  const clusters = clusterPins(pins, { baseW: 1000, baseH: 1000, zoom: 1 });
  assert.equal(CLUSTER_DISTANCE, 44);
  assert.equal(clusters.length, 1);
  assert.deepEqual(clusters[0].indices, [0, 1, 2]);
  assert.ok(Math.abs(clusters[0].x - 0.03) < 1e-9);
  assert.ok(Math.abs(clusters[0].y) < 1e-9);

  const zoomed = clusterPins(pins, { baseW: 1000, baseH: 1000, zoom: 2 });
  assert.equal(zoomed.length, 0, 'zooming in separates the chain');
});

test('clusterPins leaves the selected pin out and ignores invalid geometry', () => {
  const pins = [pin(0.0, 0.0, 'green', '1'), pin(0.02, 0.0, 'green', '2'), pin(0.04, 0.0, 'green', '3')];
  const clusters = clusterPins(pins, { baseW: 1000, baseH: 1000, zoom: 1, selectedIndex: 1 });
  assert.deepEqual(
    clusters.map((cluster) => cluster.indices),
    [[0, 2]],
  );
  const wider = clusterPins([pin(0.0, 0.0, 'green', '1'), pin(0.05, 0.0, 'green', '2'), pin(0.1, 0.0, 'green', '3')], {
    baseW: 1000,
    baseH: 1000,
    zoom: 1,
    selectedIndex: 1,
  });
  assert.deepEqual(wider, []);
  assert.deepEqual(clusterPins(pins, { baseW: 0, baseH: 1000, zoom: 1 }), []);
  assert.deepEqual(clusterPins(pins, { baseW: 1000, baseH: 1000, zoom: 0 }), []);
});

test('formatClusterGroups orders by circuit, sorts numbers and compresses runs of three or more', () => {
  const pins = [
    pin(0, 0, null, ''),
    pin(0, 0, 'green', '8'),
    pin(0, 0, 'green', '2'),
    pin(0, 0, 'green', '5'),
    pin(0, 0, 'green', '1'),
    pin(0, 0, 'green', '3'),
    pin(0, 0, 'red', '10'),
    pin(0, 0, 'red', '11'),
    pin(0, 0, 'blue', ''),
    pin(0, 0, 'green', ''),
  ];
  const groups = formatClusterGroups(
    pins,
    pins.map((_, index) => index),
  );
  assert.deepEqual(
    groups.map((group) => group.label),
    ['Blue', 'Green', 'Red', 'Off-piste'],
  );
  assert.deepEqual(groups[0].entries, [{ kind: 'tag', count: 1 }]);
  assert.deepEqual(groups[1].entries, [
    { kind: 'range', text: '1–3', count: 3 },
    { kind: 'number', text: '5', count: 1 },
    { kind: 'number', text: '8', count: 1 },
    { kind: 'tag', count: 1 },
  ]);
  assert.deepEqual(groups[2].entries, [
    { kind: 'number', text: '10', count: 1 },
    { kind: 'number', text: '11', count: 1 },
  ]);
  assert.deepEqual(groups[3].entries, [{ kind: 'tag', count: 1 }]);
});

test('orderClusterIndices follows the pill order and unnumbered pins come last per circuit', () => {
  const pins = [
    pin(0, 0, null, ''),
    pin(0, 0, 'green', ''),
    pin(0, 0, 'green', '8'),
    pin(0, 0, 'red', '2'),
    pin(0, 0, 'green', '1'),
  ];
  assert.deepEqual(orderClusterIndices(pins, [4, 3, 2, 1, 0]), [4, 2, 1, 3, 0]);
});

test('clusterAriaLabel spells out ranges, circuits and unnumbered pins', () => {
  const pins = [
    pin(0, 0, 'green', '1'),
    pin(0, 0, 'green', '2'),
    pin(0, 0, 'green', '3'),
    pin(0, 0, 'green', '5'),
    pin(0, 0, 'red', '10'),
    pin(0, 0, null, ''),
  ];
  assert.equal(
    clusterAriaLabel(pins, [0, 1, 2, 3, 4, 5]),
    '6 pins here: Green 1 to 3, 5; Red 10; Off-piste 1 unnumbered. Zoom in to separate.',
  );
});
