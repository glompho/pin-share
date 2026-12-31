// @ts-check
/**
 * Pure lookup and validation for the sidecar plan-region table. Regions tile
 * the whole normalised plan (0..1) with non-overlapping polygons, so one
 * lookup names the area or wall at any point.
 *
 * @typedef {{ id: string, name: string, polygon: [number, number][] }} PlanRegion
 */

import { segmentDistance } from './geometry.mjs';

/** Facility labels on the drawing that are not climbing wall/area regions. */
export const NON_CLIMBING_LABELS = new Set(['circuits', 'far sofas', 'front desk', 'near sofas', 'toilets']);

const EPS = 1e-9;
const COLLINEAR_EPS = 1e-7;
const ZERO_AREA_EPS = 1e-6;
const COVERAGE_GRID = 40;
const AREA_TOLERANCE = 2e-3;

/**
 * @param {number} px
 * @param {number} py
 * @param {number} ax
 * @param {number} ay
 * @param {number} bx
 * @param {number} by
 * @returns {boolean}
 */
function onSegment(px, py, ax, ay, bx, by) {
  const cross = (px - ax) * (by - ay) - (py - ay) * (bx - ax);
  if (Math.abs(cross) > COLLINEAR_EPS) return false;
  const dot = (px - ax) * (bx - ax) + (py - ay) * (by - ay);
  if (dot < -EPS) return false;
  const lengthSq = (bx - ax) * (bx - ax) + (by - ay) * (by - ay);
  return dot <= lengthSq + EPS;
}

/**
 * Point inside or on the edge of a polygon.
 * @param {number} x
 * @param {number} y
 * @param {[number, number][]} polygon
 * @returns {boolean}
 */
export function pointInPolygon(x, y, polygon) {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    if (onSegment(x, y, xi, yi, xj, yj)) return true;
    if (yi > y !== yj > y) {
      const atX = xi + ((y - yi) * (xj - xi)) / (yj - yi);
      if (x < atX) inside = !inside;
    }
  }
  return inside;
}

/**
 * @param {number} px
 * @param {number} py
 * @param {[number, number][]} polygon
 * @returns {number}
 */
function distanceToPolygon(px, py, polygon) {
  let best = Infinity;
  for (let i = 0; i < polygon.length; i += 1) {
    const [ax, ay] = polygon[i];
    const [bx, by] = polygon[(i + 1) % polygon.length];
    best = Math.min(best, segmentDistance(px, py, ax, ay, bx, by));
  }
  return best;
}

/**
 * Region containing a normalised plan point, with a nearest-edge fallback for
 * tiny rounding gaps along shared boundaries.
 * @param {PlanRegion[]} regions
 * @param {number} x
 * @param {number} y
 * @returns {PlanRegion | null}
 */
export function regionAt(regions, x, y) {
  let best = null;
  let bestDistance = Infinity;
  for (const region of regions) {
    if (pointInPolygon(x, y, region.polygon)) return region;
    const distance = distanceToPolygon(x, y, region.polygon);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = region;
    }
  }
  return best;
}

/**
 * @param {[number, number][]} polygon
 * @returns {number}
 */
export function polygonArea(polygon) {
  let twice = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const [x1, y1] = polygon[i];
    const [x2, y2] = polygon[(i + 1) % polygon.length];
    twice += x1 * y2 - x2 * y1;
  }
  return Math.abs(twice) / 2;
}

/**
 * @param {[number, number]} a
 * @param {[number, number]} b
 * @param {[number, number]} c
 * @returns {number}
 */
function cross(a, b, c) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

/**
 * @param {PlanRegion} a
 * @param {PlanRegion} b
 * @returns {boolean}
 */
function regionsOverlap(a, b) {
  /**
   * @param {[number, number]} point
   * @param {[number, number][]} polygon
   * @returns {boolean}
   */
  const onBoundary = (point, polygon) =>
    polygon.some((p, index) =>
      onSegment(
        point[0],
        point[1],
        p[0],
        p[1],
        polygon[(index + 1) % polygon.length][0],
        polygon[(index + 1) % polygon.length][1],
      ),
    );
  /**
   * @param {[number, number]} point
   * @param {[number, number][]} polygon
   * @returns {boolean}
   */
  const insideStrict = (point, polygon) => pointInPolygon(point[0], point[1], polygon) && !onBoundary(point, polygon);
  if (a.polygon.some((point) => insideStrict(point, b.polygon))) return true;
  if (b.polygon.some((point) => insideStrict(point, a.polygon))) return true;
  for (const polygon of [a.polygon, b.polygon]) {
    const other = polygon === a.polygon ? b.polygon : a.polygon;
    for (let i = 0; i < polygon.length; i += 1) {
      const p = polygon[i];
      const q = polygon[(i + 1) % polygon.length];
      if (insideStrict([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], other)) return true;
    }
  }
  for (let i = 0; i < a.polygon.length; i += 1) {
    const a1 = a.polygon[i];
    const a2 = a.polygon[(i + 1) % a.polygon.length];
    for (let j = 0; j < b.polygon.length; j += 1) {
      const b1 = b.polygon[j];
      const b2 = b.polygon[(j + 1) % b.polygon.length];
      const o1 = cross(a1, a2, b1);
      const o2 = cross(a1, a2, b2);
      const o3 = cross(b1, b2, a1);
      const o4 = cross(b1, b2, a2);
      if (o1 * o2 < -EPS && o3 * o4 < -EPS) return true;
    }
  }
  return false;
}

/**
 * Validate a region table against the labels read from map.svg.
 * @param {unknown} input
 * @param {string[]} labels
 * @returns {string[]} problems; empty when valid
 */
export function validateRegions(input, labels) {
  const errors = [];
  if (!Array.isArray(input)) return ['plan-regions.json must be an array'];
  /** @type {PlanRegion[]} */
  const regions = [];
  const ids = new Set();
  const names = new Set();
  for (const [index, raw] of input.entries()) {
    if (!raw || typeof raw !== 'object') {
      errors.push(`region ${index} is not an object`);
      continue;
    }
    const candidate = /** @type {Record<string, unknown>} */ (raw);
    const id = typeof candidate.id === 'string' ? candidate.id.trim() : '';
    const name = typeof candidate.name === 'string' ? candidate.name.trim() : '';
    const polygonRaw = candidate.polygon;
    if (!id) errors.push(`region ${index} has no id`);
    else if (ids.has(id)) errors.push(`duplicate region id "${id}"`);
    else ids.add(id);
    if (!name) errors.push(`region ${index} has no name`);
    else if (names.has(name)) errors.push(`duplicate region name "${name}"`);
    else names.add(name);
    if (!Array.isArray(polygonRaw) || polygonRaw.length < 3) {
      errors.push(`region "${id || index}" needs a polygon with at least 3 points`);
      continue;
    }
    /** @type {[number, number][]} */
    const polygon = [];
    let valid = true;
    for (const point of polygonRaw) {
      if (
        !Array.isArray(point) ||
        point.length !== 2 ||
        typeof point[0] !== 'number' ||
        typeof point[1] !== 'number' ||
        !Number.isFinite(point[0]) ||
        !Number.isFinite(point[1]) ||
        point[0] < 0 ||
        point[0] > 1 ||
        point[1] < 0 ||
        point[1] > 1
      ) {
        errors.push(`region "${id || index}" has a point outside 0..1`);
        valid = false;
        break;
      }
      polygon.push([point[0], point[1]]);
    }
    if (!valid) continue;
    const area = polygonArea(polygon);
    if (area < ZERO_AREA_EPS) errors.push(`region "${id || index}" has zero area`);
    regions.push({ id: id || `region-${index}`, name, polygon });
  }

  const expected = new Set(labels.filter((label) => !NON_CLIMBING_LABELS.has(label)));
  for (const name of expected) if (!names.has(name)) errors.push(`missing region for map label "${name}"`);
  for (const name of names) if (!expected.has(name)) errors.push(`region "${name}" is not a climbing map label`);

  for (let i = 0; i < regions.length; i += 1) {
    for (let j = i + 1; j < regions.length; j += 1) {
      if (regionsOverlap(regions[i], regions[j])) {
        errors.push(`regions "${regions[i].id}" and "${regions[j].id}" overlap`);
      }
    }
  }

  for (let ix = 0; ix < COVERAGE_GRID; ix += 1) {
    for (let iy = 0; iy < COVERAGE_GRID; iy += 1) {
      const x = (ix + 0.5) / COVERAGE_GRID;
      const y = (iy + 0.5) / COVERAGE_GRID;
      if (!regions.some((region) => pointInPolygon(x, y, region.polygon))) {
        errors.push(`uncovered gap near ${x.toFixed(3)}, ${y.toFixed(3)}`);
        ix = COVERAGE_GRID;
        break;
      }
    }
  }
  const total = regions.reduce((sum, region) => sum + polygonArea(region.polygon), 0);
  if (Math.abs(total - 1) > AREA_TOLERANCE) errors.push(`regions cover ${total.toFixed(4)} of the plan instead of 1`);
  return errors;
}
