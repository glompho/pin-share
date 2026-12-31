// @ts-check
/**
 * Pure screen-space pin clustering and cluster-label formatting. The markers
 * module turns these clusters into pill buttons and fallback chooser lists.
 *
 * @typedef {import('./types.js').Pin} Pin
 * @typedef {{ kind: 'number'|'range', text: string, count: number }} NumberEntry
 * @typedef {{ kind: 'tag', count: 1 }} TagEntry
 * @typedef {NumberEntry|TagEntry} ClusterEntry
 * @typedef {{ colour: string|null, label: string, rank: number, entries: ClusterEntry[] }} ClusterGroup
 * @typedef {{ indices: number[], x: number, y: number }} PinCluster
 */

import { COLOURS, colourFor, OFF_PISTE } from './board.mjs';

/** Screen-space distance at which two pin spots start sharing a cluster. */
export const CLUSTER_DISTANCE = 44;

/** Maximum layout width of a cluster pill before its tail collapses to +N. */
export const CLUSTER_MAX_WIDTH = 220;

/** @type {Map<string, number>} */
const CIRCUIT_RANK = new Map(COLOURS.map((circuit, index) => [circuit.id, index]));

/** @param {string|null} colour */
function rankOf(colour) {
  return colour !== null && CIRCUIT_RANK.has(colour)
    ? /** @type {number} */ (CIRCUIT_RANK.get(colour))
    : COLOURS.length;
}

/** @param {string|null} colour */
function labelOf(colour) {
  return colourFor(colour)?.label || OFF_PISTE;
}

/**
 * Group indices by circuit in Works circuit order with Off-piste last, sorting
 * numbered pins by value and unnumbered pins after them.
 *
 * @param {Pin[]} pins
 * @param {number[]} indices
 * @returns {{ colour: string|null, label: string, rank: number, items: { index: number, pin: Pin }[] }[]}
 */
function orderedGroups(pins, indices) {
  /** @type {Map<string|null, { index: number, pin: Pin }[]>} */
  const raw = new Map();
  for (const index of indices) {
    const pin = pins[index];
    if (!pin) continue;
    const key = pin.colour ?? null;
    const list = raw.get(key);
    if (list) list.push({ index, pin });
    else raw.set(key, [{ index, pin }]);
  }

  return [...raw.entries()]
    .map(([colour, items]) => {
      const sorted = [...items].sort((a, b) => {
        const aNumber = a.pin.number;
        const bNumber = b.pin.number;
        if (aNumber && bNumber) {
          const diff = Number(aNumber) - Number(bNumber);
          if (diff) return diff;
        } else if (aNumber) {
          return -1;
        } else if (bNumber) {
          return 1;
        }
        return a.index - b.index;
      });
      return { colour, label: labelOf(colour), rank: rankOf(colour), items: sorted };
    })
    .sort((a, b) => a.rank - b.rank || a.items[0].index - b.items[0].index);
}

/**
 * Find screen-space clusters among pin spots. A selected pin is left out so it
 * always stays visible on its own.
 *
 * @param {Pin[]} pins
 * @param {{ selectedIndex?: number|null, baseW: number, baseH: number, zoom: number, threshold?: number }} options
 * @returns {PinCluster[]}
 */
export function clusterPins(pins, { selectedIndex = null, baseW, baseH, zoom, threshold = CLUSTER_DISTANCE }) {
  if (!(baseW > 0) || !(baseH > 0) || !(zoom > 0) || !(threshold > 0)) return [];
  const candidates = [];
  for (let index = 0; index < pins.length; index += 1) {
    if (index !== selectedIndex) candidates.push(index);
  }
  if (candidates.length < 2) return [];

  /** @type {Map<number, number>} */
  const parent = new Map(candidates.map((index) => [index, index]));
  /** @param {number} index @returns {number} */
  const find = (index) => {
    let root = index;
    while (parent.get(root) !== root) root = /** @type {number} */ (parent.get(root));
    while (parent.get(index) !== root) {
      const next = /** @type {number} */ (parent.get(index));
      parent.set(index, root);
      index = next;
    }
    return root;
  };
  /**
   * @param {number} a
   * @param {number} b
   */
  const union = (a, b) => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA === rootB) return;
    parent.set(rootB, rootA);
  };

  for (let i = 0; i < candidates.length; i += 1) {
    const a = candidates[i];
    const pinA = pins[a];
    for (let j = i + 1; j < candidates.length; j += 1) {
      const b = candidates[j];
      const pinB = pins[b];
      const dx = (pinA.x - pinB.x) * baseW * zoom;
      const dy = (pinA.y - pinB.y) * baseH * zoom;
      if (Math.hypot(dx, dy) < threshold) union(a, b);
    }
  }

  /** @type {Map<number, number[]>} */
  const groups = new Map();
  for (const index of candidates) {
    const root = find(index);
    const group = groups.get(root);
    if (group) group.push(index);
    else groups.set(root, [index]);
  }

  const clusters = [];
  for (const indices of groups.values()) {
    if (indices.length < 2) continue;
    indices.sort((a, b) => a - b);
    let x = 0;
    let y = 0;
    for (const index of indices) {
      x += pins[index].x;
      y += pins[index].y;
    }
    clusters.push({ indices, x: x / indices.length, y: y / indices.length });
  }
  clusters.sort((a, b) => a.indices[0] - b.indices[0]);
  return clusters;
}

/**
 * Format a cluster's display groups: circuit colour, ascending numbers, runs of
 * three or more compressed, and unnumbered pins as tag entries.
 *
 * @param {Pin[]} pins
 * @param {number[]} indices
 * @returns {ClusterGroup[]}
 */
export function formatClusterGroups(pins, indices) {
  return orderedGroups(pins, indices).map((group) => {
    const numbered = group.items.filter((item) => item.pin.number);
    const unnumbered = group.items.filter((item) => !item.pin.number);
    /** @type {ClusterEntry[]} */
    const entries = [];
    let i = 0;
    while (i < numbered.length) {
      let j = i + 1;
      while (j < numbered.length && Number(numbered[j].pin.number) === Number(numbered[j - 1].pin.number) + 1) {
        j += 1;
      }
      const length = j - i;
      if (length >= 3) {
        entries.push({
          kind: 'range',
          text: `${numbered[i].pin.number}–${numbered[j - 1].pin.number}`,
          count: length,
        });
      } else {
        for (let k = i; k < j; k += 1) {
          entries.push({ kind: 'number', text: numbered[k].pin.number, count: 1 });
        }
      }
      i = j;
    }
    for (let k = 0; k < unnumbered.length; k += 1) entries.push({ kind: 'tag', count: 1 });
    return { colour: group.colour, label: group.label, rank: group.rank, entries };
  });
}

/**
 * Order indices for the fallback chooser: same circuit order and ascending
 * numbers as the pill, with unnumbered pins after numbered ones.
 *
 * @param {Pin[]} pins
 * @param {number[]} indices
 * @returns {number[]}
 */
export function orderClusterIndices(pins, indices) {
  return orderedGroups(pins, indices).flatMap((group) => group.items.map((item) => item.index));
}

/**
 * Full screen-reader label for a cluster, including every group and pin.
 *
 * @param {Pin[]} pins
 * @param {number[]} indices
 * @returns {string}
 */
export function clusterAriaLabel(pins, indices) {
  const groups = formatClusterGroups(pins, indices);
  const phrases = groups.map((group) => {
    const parts = [];
    let unnumbered = 0;
    for (const entry of group.entries) {
      if (entry.kind === 'tag') unnumbered += 1;
      else if (entry.kind === 'range') parts.push(entry.text.replace('–', ' to '));
      else parts.push(entry.text);
    }
    if (unnumbered) parts.push(`${unnumbered} unnumbered`);
    return `${group.label} ${parts.join(', ')}`;
  });
  return `${indices.length} pins here: ${phrases.join('; ')}. Zoom in to separate.`;
}
