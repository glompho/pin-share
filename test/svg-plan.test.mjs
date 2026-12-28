import assert from 'node:assert/strict';
import test from 'node:test';

import { readAreaLabels } from '../src/svg-plan.mjs';

test('readAreaLabels reads a viewBox and sorts labels by name', () => {
  const svg = `<svg viewBox="0 0 200 100">
    <g transform="translate(20 30)"><text x="10" y="10">Beta</text></g>
    <g><text x="100" y="50">Alpha</text></g>
  </svg>`;
  assert.deepEqual(readAreaLabels(svg), {
    w: 200,
    h: 100,
    areas: [
      { name: 'Alpha', x: 0.5, y: 0.5 },
      { name: 'Beta', x: 0.15, y: 0.4 },
    ],
  });
});

test('readAreaLabels maps a group transform and joins multi-line labels', () => {
  const svg = `<svg viewBox="0 0 100 100">
    <g transform="translate(50 50) rotate(90)">
      <text x="-10" y="-10">Back</text>
      <text x="-10" y="10">slab</text>
      <text x="0" y="0"></text>
    </g>
  </svg>`;
  const result = readAreaLabels(svg);
  assert.equal(result.areas.length, 1);
  assert.equal(result.areas[0]?.name, 'Back slab');
  const [x, y] = [result.areas[0]?.x ?? 0, result.areas[0]?.y ?? 0];
  assert.ok(Math.abs(x - 0.5) < 1e-9, `x was ${x}`);
  assert.ok(Math.abs(y - 0.4) < 1e-9, `y was ${y}`);
});

test('readAreaLabels reads nested group transforms and padding lines', () => {
  const svg = `<svg viewBox="0 0 100 100">
    <g transform="translate(10 10)"><g transform="scale(2)">
      <text x="5" y="15">  </text>
      <text x="10" y="20">Nested</text>
    </g></g>
  </svg>`;
  const result = readAreaLabels(svg);
  assert.deepEqual(result.areas, [{ name: 'Nested', x: 0.3, y: 0.5 }]);
});

test('readAreaLabels ignores empty groups and stray closing tags', () => {
  const svg = `<svg viewBox="0 0 100 100"></path>
    <g transform="translate(10 10)"></g>
    <g><text x="50" y="50">Only</text></g>
  </svg>`;
  assert.deepEqual(readAreaLabels(svg).areas, [{ name: 'Only', x: 0.5, y: 0.5 }]);
});

test('readAreaLabels rejects a missing or empty viewBox', () => {
  assert.throws(() => readAreaLabels('<svg></svg>'), /viewBox/);
  assert.throws(() => readAreaLabels('<svg viewBox="0 0 0 100"></svg>'), /viewBox/);
});
