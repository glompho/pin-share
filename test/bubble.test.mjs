import assert from 'node:assert/strict';
import test from 'node:test';

import {
  bubbleRect,
  chooseBubbleSpot,
  DOT_CLEAR,
  insideView,
  overlaps,
  spotPoint,
  WALL_GAP,
  wallDistance,
} from '../src/geometry.mjs';

/**
 * @typedef {{ left: number, top: number, right: number, bottom: number }} Rect
 * @typedef {{ x: number, y: number }} Point
 * @typedef {{ n: number, cells: Map<string, number[][]> }} WallGrid
 */

/**
 * @param {Partial<{
 *   rect: Rect,
 *   view: Rect,
 *   dots: Point[],
 *   occupied: Rect[],
 *   wallGrid: WallGrid | null,
 * }>} [overrides]
 */
function baseInput(overrides = {}) {
  return {
    rect: { left: 100, top: 100, right: 140, bottom: 160 },
    w: 40,
    h: 60,
    bw: 20,
    bh: 20,
    view: { left: 0, top: 0, right: 1000, bottom: 1000 },
    dots: [],
    occupied: [],
    stage: { left: 0, top: 0, width: 1000, height: 1000 },
    wallGrid: null,
    mapWidth: 1000,
    ...overrides,
  };
}

/**
 * @param {Rect} box
 * @returns {Point}
 */
function centreOf(box) {
  return { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
}

test('chooseBubbleSpot takes the first candidate when nothing is in the way', () => {
  const input = baseInput();
  const choice = chooseBubbleSpot(input);
  assert.equal(choice.angle, 0);
  assert.equal(choice.scale, 1);
  const point = spotPoint({ angle: 0, scale: 1 }, input.w, input.h, input.bw, input.bh);
  assert.deepEqual(choice.box, bubbleRect(input.rect, point.x, point.y, input.bw, input.bh));
});

test('chooseBubbleSpot clears occupied bubbles and prefers fewer bubble hits', () => {
  const input = baseInput();
  const preferred = chooseBubbleSpot(input);
  const blocked = preferred.box;
  const choice = chooseBubbleSpot(baseInput({ occupied: [blocked] }));
  assert.notDeepEqual(choice.box, blocked);
  assert.equal(overlaps(choice.box, blocked, 2), false);
});

test('chooseBubbleSpot stays off other pins dots when a clear spot exists', () => {
  const input = baseInput();
  const preferred = bubbleRect(
    input.rect,
    spotPoint({ angle: 0, scale: 1 }, input.w, input.h, input.bw, input.bh).x,
    spotPoint({ angle: 0, scale: 1 }, input.w, input.h, input.bw, input.bh).y,
    input.bw,
    input.bh,
  );
  const dot = centreOf(preferred);
  const choice = chooseBubbleSpot(baseInput({ dots: [dot] }));
  assert.notDeepEqual(choice.box, preferred);
  const centre = centreOf(choice.box);
  const distance = Math.hypot(centre.x - dot.x, centre.y - dot.y);
  assert.ok(distance >= input.bw / 2 + DOT_CLEAR - 1e-9);
});

test('chooseBubbleSpot rejects candidates outside the view', () => {
  const input = baseInput();
  const preferred = chooseBubbleSpot(input).box;
  const view = { left: 0, top: 101, right: 300, bottom: 300 };
  const choice = chooseBubbleSpot(baseInput({ view }));
  assert.equal(insideView(choice.box, view), true);
  assert.notDeepEqual(choice.box, preferred);
});

test('chooseBubbleSpot falls back to the default spot when nothing fits the view', () => {
  const input = baseInput({ view: { left: 0, top: 0, right: 10, bottom: 10 } });
  const choice = chooseBubbleSpot(input);
  const point = spotPoint({ angle: 0, scale: 1 }, input.w, input.h, input.bw, input.bh);
  assert.equal(choice.angle, 0);
  assert.equal(choice.scale, 1);
  assert.deepEqual(choice.box, bubbleRect(input.rect, point.x, point.y, input.bw, input.bh));
});

test('chooseBubbleSpot puts wall clearance ahead of candidate order', () => {
  const wallGrid = {
    n: 1,
    cells: new Map([['0,0', [[0, 0.08, 1, 0.08]]]]),
  };
  const input = baseInput({ wallGrid });
  const choice = chooseBubbleSpot(input);
  const preferred = chooseBubbleSpot(baseInput()).box;
  assert.notDeepEqual(choice.box, preferred);

  const centre = centreOf(choice.box);
  const clearance = wallDistance(centre.x, centre.y, input.bw / 2, input.stage, wallGrid, input.mapWidth);
  assert.ok(clearance >= WALL_GAP - 1e-9);

  const blockedCentre = centreOf(preferred);
  const blockedClearance = wallDistance(
    blockedCentre.x,
    blockedCentre.y,
    input.bw / 2,
    input.stage,
    wallGrid,
    input.mapWidth,
  );
  assert.ok(blockedClearance < WALL_GAP);
});
