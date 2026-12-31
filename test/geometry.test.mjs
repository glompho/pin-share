import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyMatrix,
  BUBBLE_ANGLES,
  BUBBLE_SCALES,
  bubbleCandidates,
  bubbleRect,
  choosePillSpot,
  closestPointOnSegment,
  DOT_CLEAR,
  identityMatrix,
  insideView,
  lexLess,
  multiplyMatrices,
  nearestWallPoint,
  numbersIn,
  overlaps,
  parseTransform,
  SNAP_REACH,
  segmentDistance,
  spotPoint,
  WALL_GAP,
  wallDistance,
} from '../src/geometry.mjs';

/**
 * @param {number} actual
 * @param {number} expected
 * @param {string} [message]
 * @returns {void}
 */
const close = (actual, expected, message) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, message ?? `${actual} should be ${expected}`);

test('numbersIn reads integers, decimals and exponents', () => {
  assert.deepEqual(numbersIn('translate(10, -2.5e2) rotate(45)'), [10, -250, 45]);
  assert.deepEqual(numbersIn('nothing'), []);
});

test('matrix multiplication and point mapping agree with transform order', () => {
  const translate = parseTransform('translate(100 20)');
  const scale = parseTransform('scale(2)');
  const combined = multiplyMatrices(translate, scale);
  assert.deepEqual(applyMatrix(combined, 3, 4), [106, 28]);

  const identity = identityMatrix();
  assert.deepEqual(applyMatrix(identity, 7, -3), [7, -3]);

  const rectScale = parseTransform('scale(2 3)');
  assert.deepEqual(applyMatrix(rectScale, 4, 5), [8, 15]);
});

test('parseTransform rotates around an explicit centre or the origin', () => {
  const aroundOrigin = parseTransform('rotate(90)');
  const [x, y] = applyMatrix(aroundOrigin, 1, 0);
  close(x, 0);
  close(y, 1);

  const aroundCentre = parseTransform('rotate(180 5 5)');
  const [cx, cy] = applyMatrix(aroundCentre, 6, 5);
  close(cx, 4);
  close(cy, 5);
});

test('parseTransform applies matrix() and ignores unknown transforms', () => {
  const m = parseTransform('skewX(30) matrix(1 0 0 1 12 34)');
  assert.deepEqual(applyMatrix(m, 2, 3), [14, 37]);
});

test('parseTransform handles a nested SVG label transform', () => {
  const label = parseTransform('translate(100 200) rotate(-90 10 20)');
  const [x, y] = applyMatrix(label, 20, 20);
  close(x, 110);
  close(y, 210);
});

test('closestPointOnSegment clamps to both ends and matches segmentDistance', () => {
  assert.deepEqual(closestPointOnSegment(0.5, 1, 0, 0, 1, 0), { x: 0.5, y: 0, distance: 1 });
  assert.deepEqual(closestPointOnSegment(-1, 0, 0, 0, 2, 0), { x: 0, y: 0, distance: 1 });
  assert.deepEqual(closestPointOnSegment(3, 4, 0, 0, 2, 0), { x: 2, y: 0, distance: Math.sqrt(17) });
  close(segmentDistance(0.5, 1, 0, 0, 1, 0), 1);
});

const grid = {
  n: 1,
  cells: new Map([['0,0', [[0.2, 0.2, 0.8, 0.2]]]]),
};

test('nearestWallPoint snaps onto an in-range segment and ignores walls out of reach', () => {
  const hit = nearestWallPoint(0.5, 0.21, grid);
  assert.ok(hit);
  close(hit.x, 0.5);
  close(hit.y, 0.2);
  assert.equal(nearestWallPoint(0.5, 0.5, grid), null);
  assert.equal(nearestWallPoint(0.5, 0.21, null), null);
  assert.equal(SNAP_REACH, 0.02);
});

test('nearestWallPoint prefers a custom reach when given one', () => {
  assert.equal(nearestWallPoint(0.5, 0.5, grid), null);
  assert.ok(nearestWallPoint(0.5, 0.5, grid, 0.4));
});

test('wallDistance measures from a bubble edge to the ink edge', () => {
  const stage = { left: 0, top: 0, width: 100, height: 100 };
  const wall = {
    n: 1,
    cells: new Map([['0,0', [[0, 0.5, 1, 0.5]]]]),
  };
  const mapWidth = 100;
  const distance = wallDistance(50, 20, 10, stage, wall, mapWidth);
  close(distance, 30 - 10 - stage.width / mapWidth);
  assert.equal(wallDistance(50, 20, 10, stage, null, mapWidth), Infinity);
  assert.ok(WALL_GAP > 0);
});

test('overlap, view and priority helpers implement their geometry', () => {
  const a = { left: 0, top: 0, right: 10, bottom: 10 };
  const b = { left: 9, top: 9, right: 20, bottom: 20 };
  assert.equal(overlaps(a, b), true);
  assert.equal(overlaps(a, b, -2), false);
  assert.equal(overlaps(a, { left: 11, top: 0, right: 20, bottom: 10 }), false);

  const view = { left: 0, top: 0, right: 100, bottom: 100 };
  assert.equal(insideView({ left: 6, top: 6, right: 94, bottom: 94 }, view), true);
  assert.equal(insideView({ left: 5, top: 6, right: 94, bottom: 94 }, view), false);

  assert.equal(lexLess([0, 1, 2], [0, 1, 3]), true);
  assert.equal(lexLess([1, 0], [0, 9]), false);
  assert.equal(lexLess([0, 1], [0, 1]), false);
});

test('bubble candidates enumerate unique radii and angles in priority order', () => {
  const list = bubbleCandidates(100, 100, 30, 20);
  assert.equal(list.length, BUBBLE_SCALES.length * BUBBLE_ANGLES.length);
  assert.deepEqual(
    list.slice(0, BUBBLE_ANGLES.length).map((item) => [item.angle, item.scale]),
    BUBBLE_ANGLES.map((angle) => [angle, BUBBLE_SCALES[0]]),
  );
  const first = list[0];
  assert.ok(first);
  close(first.x, 100);
  close(first.y, 100 - 30);
  assert.ok(list.every((item) => item.scale >= 0.8 && item.scale <= 1.4));

  const crowded = bubbleCandidates(100, 100, 10, 30);
  assert.ok(crowded.every((item) => Math.hypot(item.x - 100, item.y - 100) >= 30 - 1e-9));
});

test('bubbleRect and spotPoint place a bubble relative to the pin', () => {
  const outer = { left: 10, top: 20, right: 50, bottom: 60 };
  assert.deepEqual(bubbleRect(outer, 5, 6, 8, 10), {
    left: 11,
    top: 21,
    right: 19,
    bottom: 31,
  });

  const point = spotPoint({ angle: 0, scale: 1 }, 40, 60, 20, 20);
  assert.deepEqual(
    { x: point.x, y: point.y, dotX: point.dotX, dotY: point.dotY },
    {
      x: 20,
      y: 10,
      dotX: 20,
      dotY: 53.5,
    },
  );
  const minimum = spotPoint({ angle: 0, scale: 0.1 }, 40, 60, 20, 20);
  close(minimum.y, 53.5 - (20 / 2 + DOT_CLEAR + 0.5));
});

test('choosePillSpot places a pill around its anchor with the bubble preferences', () => {
  const stage = { left: 0, top: 0, width: 400, height: 400 };
  const view = { left: 0, top: 0, right: 400, bottom: 400 };
  const free = choosePillSpot({
    anchor: { x: 200, y: 200 },
    bw: 100,
    bh: 44,
    view,
    dots: [],
    occupied: [],
    stage,
    wallGrid: null,
    mapWidth: 400,
  });
  assert.equal(free.angle, 0);
  assert.equal(free.scale, 1);
  close(free.dx, 0);
  close(free.dy, -(22 + DOT_CLEAR));
  assert.deepEqual(free.box, { left: 150, top: 144, right: 250, bottom: 188 });

  const wall = { n: 1, cells: new Map([['0,0', [[0, 0.5, 1, 0.5]]]]) };
  const belowWall = choosePillSpot({
    anchor: { x: 200, y: 210 },
    bw: 80,
    bh: 44,
    view,
    dots: [],
    occupied: [],
    stage,
    wallGrid: wall,
    mapWidth: 400,
  });
  assert.ok(belowWall.box.top > 200, JSON.stringify(belowWall));

  const occupied = [{ left: 140, top: 130, right: 260, bottom: 190 }];
  const clear = choosePillSpot({
    anchor: { x: 200, y: 200 },
    bw: 100,
    bh: 44,
    view,
    dots: [],
    occupied,
    stage,
    wallGrid: null,
    mapWidth: 400,
  });
  assert.equal(overlaps(clear.box, occupied[0], 0), false, JSON.stringify(clear));
});
