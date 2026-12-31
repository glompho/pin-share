// @ts-check
/**
 * Pure plan geometry shared by the build, the page and the unit tests.
 *
 * No DOM, no globals: the app keeps its wall grid, view rects and DOM elements
 * and passes them in. `build.mjs` inlines this file into the page the same way
 * it inlines board.mjs and store.mjs.
 *
 * @typedef {{ a: number, b: number, c: number, d: number, e: number, f: number }} Matrix
 * @typedef {{ left: number, top: number, right: number, bottom: number }} Rect
 * @typedef {{ n: number, cells: Map<string, number[][]> }} WallGrid
 * @typedef {{ x: number, y: number }} Point
 * @typedef {{ left: number, top: number, width: number, height: number }} Stage
 * @typedef {{ angle: number, scale: number, box: Rect }} BubbleChoice
 */

export const WALL_GAP = 24; // preferred clear px between a bubble's edge and the ink
export const WALL_CELLS = 16; // wall spatial-grid resolution
export const DOT_CLEAR = 12; // clear px kept between a bubble and a pin's exact spot
export const SNAP_REACH = 0.02; // plan-space radius a tap may travel to meet a wall

/* A fine enough grid that a clear slot between two samples is not missed:
   angles every 10° (0, ±10, … 180) and leaders from 0.8x to 1.4x. */
export const BUBBLE_ANGLES = (() => {
  const list = [0];
  for (let deg = 10; deg <= 180; deg += 10) list.push(deg, -deg);
  return list;
})();

export const BUBBLE_SCALES = [0.8, 0.85, 0.9, 0.95, 1, 1.05, 1.1, 1.15, 1.2, 1.25, 1.3, 1.35, 1.4].sort(
  (a, b) => Math.abs(a - 1) - Math.abs(b - 1),
);

const NUMBER = /-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?/g;

/**
 * @param {string} text
 * @returns {number[]}
 */
export function numbersIn(text) {
  return (text.match(NUMBER) || []).map(Number);
}

/** @returns {Matrix} */
export function identityMatrix() {
  return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
}

/**
 * @param {Matrix} a
 * @param {Matrix} b
 * @returns {Matrix}
 */
export function multiplyMatrices(a, b) {
  return {
    a: a.a * b.a + a.c * b.b,
    b: a.b * b.a + a.d * b.b,
    c: a.a * b.c + a.c * b.d,
    d: a.b * b.c + a.d * b.d,
    e: a.a * b.e + a.c * b.f + a.e,
    f: a.b * b.e + a.d * b.f + a.f,
  };
}

/* Parse the plan's own translate/rotate/scale/matrix rather than getCTM(), so
   the wall grid is identical in every engine (getCTM can differ subtly across
   browsers, e.g. whether it folds in ancestor CSS transforms). */
/**
 * @param {string} text
 * @returns {Matrix}
 */
export function parseTransform(text) {
  let m = identityMatrix();
  for (const [, kind, argText] of text.matchAll(/(translate|rotate|scale|matrix)\(([^)]*)\)/g)) {
    const n = numbersIn(argText);
    if (kind === 'translate') {
      m = multiplyMatrices(m, { a: 1, b: 0, c: 0, d: 1, e: n[0] || 0, f: n[1] || 0 });
    } else if (kind === 'rotate') {
      const angle = ((n[0] || 0) * Math.PI) / 180;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const cx = n[1] || 0;
      const cy = n[2] || 0;
      m = multiplyMatrices(
        m,
        multiplyMatrices(
          multiplyMatrices({ a: 1, b: 0, c: 0, d: 1, e: cx, f: cy }, { a: cos, b: sin, c: -sin, d: cos, e: 0, f: 0 }),
          { a: 1, b: 0, c: 0, d: 1, e: -cx, f: -cy },
        ),
      );
    } else if (kind === 'scale') {
      const sx = n[0] ?? 1;
      const sy = n[1] ?? sx;
      m = multiplyMatrices(m, { a: sx, b: 0, c: 0, d: sy, e: 0, f: 0 });
    } else if (kind === 'matrix' && n.length >= 6) {
      m = multiplyMatrices(m, { a: n[0], b: n[1], c: n[2], d: n[3], e: n[4], f: n[5] });
    }
  }
  return m;
}

/**
 * @param {Matrix} m
 * @param {number} x
 * @param {number} y
 * @returns {[number, number]}
 */
export function applyMatrix(m, x, y) {
  return [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f];
}

/**
 * @param {number} px
 * @param {number} py
 * @param {number} ax
 * @param {number} ay
 * @param {number} bx
 * @param {number} by
 * @returns {{ x: number, y: number, distance: number }}
 */
export function closestPointOnSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  const x = ax + t * dx;
  const y = ay + t * dy;
  return { x, y, distance: Math.hypot(px - x, py - y) };
}

/**
 * @param {number} px
 * @param {number} py
 * @param {number} ax
 * @param {number} ay
 * @param {number} bx
 * @param {number} by
 * @returns {number}
 */
export function segmentDistance(px, py, ax, ay, bx, by) {
  return closestPointOnSegment(px, py, ax, ay, bx, by).distance;
}

/**
 * @param {number} cx
 * @param {number} cy
 * @param {number} radius
 * @param {Stage} stage
 * @param {WallGrid|null} wallGrid
 * @param {number} mapWidth
 * @returns {number}
 */
export function wallDistance(cx, cy, radius, stage, wallGrid, mapWidth) {
  if (!wallGrid) return Infinity;
  const n = wallGrid.n;
  /* Measure from the ink's edge, not the centre line: the stroke is 2 map
     units wide, so its half-width grows as the plan is zoomed. */
  const inkHalf = stage.width / mapWidth;
  const reach = radius + inkHalf + WALL_GAP;
  const mx = reach / stage.width;
  const my = reach / stage.height;
  const nx = (cx - stage.left) / stage.width;
  const ny = (cy - stage.top) / stage.height;

  const i0 = Math.max(0, Math.floor((nx - mx) * n));
  const i1 = Math.min(n - 1, Math.floor((nx + mx) * n));
  const j0 = Math.max(0, Math.floor((ny - my) * n));
  const j1 = Math.min(n - 1, Math.floor((ny + my) * n));

  const seen = new Set();
  let nearest = Infinity;
  for (let i = i0; i <= i1; i += 1) {
    for (let j = j0; j <= j1; j += 1) {
      const list = wallGrid.cells.get(`${i},${j}`);
      if (!list) continue;
      for (const seg of list) {
        if (seen.has(seg)) continue;
        seen.add(seg);
        const [ax, ay, bx, by] = seg;
        const distance = segmentDistance(
          cx,
          cy,
          stage.left + ax * stage.width,
          stage.top + ay * stage.height,
          stage.left + bx * stage.width,
          stage.top + by * stage.height,
        );
        if (distance < nearest) nearest = distance;
      }
    }
  }
  return nearest === Infinity ? Infinity : nearest - radius - inkHalf;
}

/* The closest point on any wall to a normalised plan point (0..1), searched
   in the grid cells within SNAP_REACH. Returns null when the walls have not
   been lifted (no plan drawn yet), or when the nearest wall is further away
   than a tap should reasonably be nudged. */
/**
 * @param {number} nx
 * @param {number} ny
 * @param {WallGrid|null} wallGrid
 * @param {number} [reach]
 * @returns {Point|null}
 */
export function nearestWallPoint(nx, ny, wallGrid, reach = SNAP_REACH) {
  if (!wallGrid) return null;
  const n = wallGrid.n;
  const i0 = Math.max(0, Math.floor((nx - reach) * n));
  const i1 = Math.min(n - 1, Math.floor((nx + reach) * n));
  const j0 = Math.max(0, Math.floor((ny - reach) * n));
  const j1 = Math.min(n - 1, Math.floor((ny + reach) * n));

  const seen = new Set();
  /** @type {Point|null} */
  let best = null;
  let bestDistance = reach;
  for (let i = i0; i <= i1; i += 1) {
    for (let j = j0; j <= j1; j += 1) {
      const list = wallGrid.cells.get(`${i},${j}`);
      if (!list) continue;
      for (const seg of list) {
        if (seen.has(seg)) continue;
        seen.add(seg);
        const [ax, ay, bx, by] = seg;
        const closest = closestPointOnSegment(nx, ny, ax, ay, bx, by);
        if (closest.distance < bestDistance) {
          bestDistance = closest.distance;
          best = { x: closest.x, y: closest.y };
        }
      }
    }
  }
  return best;
}

/**
 * @param {Rect} a
 * @param {Rect} b
 * @param {number} [pad]
 * @returns {boolean}
 */
export const overlaps = (a, b, pad = 0) =>
  a.left < b.right + pad && a.right > b.left - pad && a.top < b.bottom + pad && a.bottom > b.top - pad;

/* Lexicographic compare, so the first difference decides the priority. */
/**
 * @param {number[]} a
 * @param {number[]} b
 * @returns {boolean}
 */
export function lexLess(a, b) {
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return a[i] < b[i];
  }
  return false;
}

/**
 * @param {Rect} rect
 * @param {Rect} view
 * @returns {boolean}
 */
export const insideView = (rect, view) =>
  rect.left >= view.left + 6 &&
  rect.top >= view.top + 6 &&
  rect.right <= view.right - 6 &&
  rect.bottom <= view.bottom - 6;

/**
 * @param {number} dotX
 * @param {number} dotY
 * @param {number} radius
 * @param {number} minRadius
 * @returns {{ angle: number, scale: number, x: number, y: number }[]}
 */
export function bubbleCandidates(dotX, dotY, radius, minRadius) {
  const list = [];
  const seen = new Set();
  for (const scale of BUBBLE_SCALES) {
    const r = Math.max(minRadius, radius * scale);
    const key = Math.round(r * 10);
    if (seen.has(key)) continue;
    seen.add(key);
    for (const deg of BUBBLE_ANGLES) {
      const a = (deg * Math.PI) / 180;
      list.push({
        angle: deg,
        scale,
        x: dotX + Math.sin(a) * r,
        y: dotY - Math.cos(a) * r,
      });
    }
  }
  return list;
}

/**
 * @param {Rect} outer
 * @param {number} cx
 * @param {number} cy
 * @param {number} bw
 * @param {number} bh
 * @returns {Rect}
 */
export function bubbleRect(outer, cx, cy, bw, bh) {
  return {
    left: outer.left + cx - bw / 2,
    top: outer.top + cy - bh / 2,
    right: outer.left + cx + bw / 2,
    bottom: outer.top + cy + bh / 2,
  };
}

/* Turn a remembered { angle, scale } into a bubble centre relative to the
   pin's top-left, for the current pin/bubble size. */
/**
 * @param {{ angle: number, scale: number }} spot
 * @param {number} w
 * @param {number} h
 * @param {number} bw
 * @param {number} bh
 * @returns {{ x: number, y: number, dotX: number, dotY: number }}
 */
export function spotPoint(spot, w, h, bw, bh) {
  const dotX = w / 2;
  const dotY = h - 6.5;
  const radius = Math.max(0, dotY - bh / 2);
  const minRadius = bw / 2 + DOT_CLEAR + 0.5;
  const r = Math.max(minRadius, radius * spot.scale);
  const angle = (spot.angle * Math.PI) / 180;
  return { x: dotX + Math.sin(angle) * r, y: dotY - Math.cos(angle) * r, dotX, dotY };
}

/* Pick the best bubble spot for one pin: clear of already-placed bubbles first,
   then other pins' dots, then hand-drawn walls, with candidate order breaking
   ties. Falls back to the default above-the-pin spot when no candidate fits. */
/**
 * @param {{
 *   rect: Rect,
 *   w: number,
 *   h: number,
 *   bw: number,
 *   bh: number,
 *   view: Rect,
 *   dots: Point[],
 *   occupied: Rect[],
 *   stage: Stage,
 *   wallGrid: WallGrid|null,
 *   mapWidth: number,
 * }} input
 * @returns {BubbleChoice}
 */
export function chooseBubbleSpot({ rect, w, h, bw, bh, view, dots, occupied, stage, wallGrid, mapWidth }) {
  const dotX = w / 2;
  const dotY = h - 6.5;
  const radius = Math.max(0, dotY - bh / 2);
  const minRadius = bw / 2 + DOT_CLEAR + 0.5;
  const reach = bw / 2 + DOT_CLEAR;
  /** @type {BubbleChoice|null} */
  let choice = null;
  /** @type {number[]|null} */
  let bestKey = null;

  for (const [order, candidate] of bubbleCandidates(dotX, dotY, radius, minRadius).entries()) {
    const box = bubbleRect(rect, candidate.x, candidate.y, bw, bh);
    if (!insideView(box, view)) continue;

    const cx = rect.left + candidate.x;
    const cy = rect.top + candidate.y;
    let dotHits = 0;
    for (const dot of dots) {
      const dx = cx - dot.x;
      const dy = cy - dot.y;
      if (dx * dx + dy * dy < reach * reach) dotHits += 1;
    }
    let bubbleHits = 0;
    for (const other of occupied) if (overlaps(box, other, 2)) bubbleHits += 1;
    const wallScore = Math.max(0, WALL_GAP - wallDistance(cx, cy, bw / 2, stage, wallGrid, mapWidth));

    const key = [bubbleHits, dotHits, wallScore, order];
    if (!bestKey || lexLess(key, bestKey)) {
      bestKey = key;
      choice = { angle: candidate.angle, scale: candidate.scale, box };
    }
  }

  if (choice) return choice;

  const point = spotPoint({ angle: 0, scale: 1 }, w, h, bw, bh);
  return {
    angle: 0,
    scale: 1,
    box: bubbleRect(rect, point.x, point.y, bw, bh),
  };
}

/**
 * Clearance between a capsule-shaped pill and the nearest wall, approximated
 * with circles of the pill's half-height along its long axis.
 *
 * @param {Rect} box
 * @param {Stage} stage
 * @param {WallGrid|null} wallGrid
 * @param {number} mapWidth
 * @returns {number}
 */
function pillWallClearance(box, stage, wallGrid, mapWidth) {
  if (!wallGrid) return Infinity;
  const width = box.right - box.left;
  const height = box.bottom - box.top;
  const cx = (box.left + box.right) / 2;
  const cy = (box.top + box.bottom) / 2;
  if (width >= height) {
    const r = height / 2;
    const span = Math.max(0, width - 2 * r);
    const steps = Math.max(1, Math.ceil(span / Math.max(1, 2 * r)));
    let nearest = Infinity;
    for (let i = 0; i <= steps; i += 1) {
      const x = box.left + r + (span * i) / steps;
      nearest = Math.min(nearest, wallDistance(x, cy, r, stage, wallGrid, mapWidth));
    }
    return nearest;
  }
  const r = width / 2;
  const span = Math.max(0, height - 2 * r);
  const steps = Math.max(1, Math.ceil(span / Math.max(1, 2 * r)));
  let nearest = Infinity;
  for (let i = 0; i <= steps; i += 1) {
    const y = box.top + r + (span * i) / steps;
    nearest = Math.min(nearest, wallDistance(cx, y, r, stage, wallGrid, mapWidth));
  }
  return nearest;
}

/**
 * Pick the best spot for a cluster pill around its anchor: clear of placed
 * pills first, then pin dots, then walls, with the same candidate order and
 * preference as chooseBubbleSpot. `dx`/`dy` are screen-pixel offsets from the
 * anchor, used inside the inverse-scaled cluster wrapper.
 *
 * @param {{
 *   anchor: Point,
 *   bw: number,
 *   bh: number,
 *   view: Rect,
 *   dots: Point[],
 *   occupied: Rect[],
 *   stage: Stage,
 *   wallGrid: WallGrid|null,
 *   mapWidth: number,
 * }} input
 * @returns {{ angle: number, scale: number, dx: number, dy: number, box: Rect }}
 */
export function choosePillSpot({ anchor, bw, bh, view, dots, occupied, stage, wallGrid, mapWidth }) {
  const hw = bw / 2;
  const hh = bh / 2;
  /** @type {{ angle: number, scale: number, dx: number, dy: number, box: Rect } | null} */
  let choice = null;
  /** @type {number[]|null} */
  let bestKey = null;
  let order = 0;
  for (const scale of BUBBLE_SCALES) {
    for (const deg of BUBBLE_ANGLES) {
      const a = (deg * Math.PI) / 180;
      const sin = Math.sin(a);
      const cos = Math.cos(a);
      const support = hw * Math.abs(sin) + hh * Math.abs(cos);
      const r = (support + DOT_CLEAR) * scale;
      const dx = sin * r;
      const dy = -cos * r;
      const cx = anchor.x + dx;
      const cy = anchor.y + dy;
      const box = { left: cx - hw, top: cy - hh, right: cx + hw, bottom: cy + hh };
      if (!insideView(box, view)) {
        order += 1;
        continue;
      }

      let dotHits = 0;
      for (const dot of dots) {
        const point = { left: dot.x, top: dot.y, right: dot.x, bottom: dot.y };
        if (overlaps(box, point, DOT_CLEAR)) dotHits += 1;
      }
      let pillHits = 0;
      for (const other of occupied) if (overlaps(box, other, 2)) pillHits += 1;
      if (bestKey && (pillHits > bestKey[0] || (pillHits === bestKey[0] && dotHits > bestKey[1]))) {
        order += 1;
        continue;
      }

      const wallScore = Math.max(0, WALL_GAP - pillWallClearance(box, stage, wallGrid, mapWidth));
      /** @type {number[]} */
      const key = [pillHits, dotHits, wallScore, order];
      if (!bestKey || lexLess(key, bestKey)) {
        bestKey = key;
        choice = { angle: deg, scale, dx, dy, box };
        if (pillHits === 0 && dotHits === 0 && wallScore === 0) return choice;
      }
      order += 1;
    }
  }

  if (choice) return choice;
  const r = hh + DOT_CLEAR;
  const cx = anchor.x;
  const cy = anchor.y - r;
  return {
    angle: 0,
    scale: 1,
    dx: 0,
    dy: -r,
    box: { left: cx - hw, top: cy - hh, right: cx + hw, bottom: cy + hh },
  };
}
