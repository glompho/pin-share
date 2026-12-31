import { colourFor } from './board.mjs';
import {
  CLUSTER_DISTANCE,
  CLUSTER_MAX_WIDTH,
  clusterAriaLabel,
  clusterPins,
  formatClusterGroups,
} from './clusters.mjs';
import { areaNameAt, cap, circuitKey, els, lookFor, reduceMotion, state, world } from './core.mjs';
import { toast } from './feedback.mjs';
import {
  bubbleRect,
  chooseBubbleSpot,
  choosePillSpot,
  numbersIn,
  overlaps,
  parseTransform,
  spotPoint,
  WALL_CELLS,
} from './geometry.mjs';
import { MAP } from './plan-data.mjs';
import { centreOn, closeClusterChooser, MAX_ZOOM, openClusterChooser, selectPin } from './runtime.mjs';
/**
 * Marker rendering, wall-aware bubble placement and the wall grid.
 */

/**
 * @typedef {import('./types.js').Pin} Pin
 * @typedef {import('./geometry.mjs').Point} Point
 * @typedef {import('./geometry.mjs').Rect} Rect
 * @typedef {HTMLElement & { __pin?: Pin }} PinElement
 * @typedef {{
 *   el: HTMLElement,
 *   groupEl: HTMLElement,
 *   count: number,
 * }} ClusterToken
 * @typedef {HTMLButtonElement & {
 *   __clusterTokens?: ClusterToken[],
 *   __clusterTail?: HTMLElement,
 * }} ClusterElement
 * @typedef {HTMLDivElement & {
 *   __clusterPill?: ClusterElement,
 *   __clusterLeaders?: HTMLElement,
 *   __clusterX?: number,
 *   __clusterY?: number,
 *   __clusterIndices?: number[],
 * }} ClusterWrapper
 * @typedef {{ angle: number, scale: number }} Spot
 * @typedef {{ angle: number, scale: number, order: number }} StoredSpot
 * @typedef {{
 *   el: HTMLElement,
 *   bubble: HTMLElement,
 *   stem: HTMLElement,
 *   w: number,
 *   h: number,
 *   bw: number,
 *   bh: number,
 * }} PinParts
 * @typedef {PinParts & {
 *   pin: Pin,
 *   index: number,
 *   rect: DOMRect,
 *   spot: StoredSpot | null,
 *   dot: Point,
 *   center: { x: number, y: number, dotX: number, dotY: number },
 *   box: Rect,
 *   density: number,
 * }} PlacementItem
 */

export const TAG_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 4.5h8l7 7-8 8-7-7v-8Z"/><circle cx="8.5" cy="8.5" r="1.2"/></svg>';

/* Done tick for a map marker: an ink underlay plus a white tick on top, so the
   outline matches the white-fill + ink-stroke weight of the number. */
const DONE_TICK_SVG =
  '<svg viewBox="0 0 18 18" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="pin__tick-ink" d="M4 9.5 7.3 12.8 14 5.5" stroke-width="5"/><path class="pin__tick-fill" d="M4 9.5 7.3 12.8 14 5.5" stroke-width="2.4"/></svg>';

/** @returns {boolean} */
function fullPinMode() {
  return state.pinMode === 'pin' || state.pinMode === 'separate';
}

/** @returns {boolean} */
function clusteringActive() {
  return state.pinMode === 'pin' || state.pinMode === 'dot';
}

/** @returns {string} */
function clusterKey() {
  return `${state.pinMode}|${state.baseW}|${state.baseH}|${state.zoom}`;
}

/** @type {number} */
let clusterTimer = 0;
/** @type {number} */
let clusterFallbackTimer = 0;
/** @type {string} */
let renderedClusterKey = '';

export function renderMarkers() {
  const full = fullPinMode();
  const clusters = clusteringActive()
    ? clusterPins(state.pins, {
        selectedIndex: state.selected,
        baseW: state.baseW,
        baseH: state.baseH,
        zoom: state.zoom,
      })
    : [];
  const clustered = new Set(clusters.flatMap((cluster) => cluster.indices));
  const frag = document.createDocumentFragment();
  /** @type {PinElement[]} */
  const built = [];
  const filter = state.circuitFilter;
  state.pins.forEach((pin, index) => {
    const el = buildPin(pin, { draft: false, index });
    el.__pin = pin;
    if (filter) el.classList.add(circuitKey(pin.colour) === filter ? 'is-filter-match' : 'is-filtered-out');
    if (clustered.has(index)) {
      el.hidden = true;
      el.classList.add('is-clustered');
    }
    built.push(el);
    frag.append(el);
  });
  for (const cluster of clusters) frag.append(buildCluster(cluster.indices, cluster.x, cluster.y));
  let draftEl = null;
  if (state.draft) {
    draftEl = buildPin(
      {
        x: state.draft.x,
        y: state.draft.y,
        colour: state.draft.colour,
        number: state.draft.number,
        caption: '',
      },
      { draft: true },
    );
    frag.append(draftEl);
  }
  if (
    state.pulsedPin &&
    state.selected !== null &&
    built[state.selected] &&
    built[state.selected].__pin === state.pulsedPin
  ) {
    built[state.selected].classList.add('is-pulsed');
  }
  els.markers.replaceChildren(frag);
  for (const raw of els.markers.querySelectorAll('.cluster')) {
    truncateCluster(/** @type {ClusterElement} */ (raw));
  }

  /* Put every remembered marker back before the next paint. Rebuilding the
     nodes is unavoidable (selection changes classes), but this way a pin's
     bubble never flickers to its default spot first. Dots/tiny/separate modes
     use their own CSS, so only full pins carry the inline offsets. */
  if (full) {
    for (const el of built) {
      const spot = el.__pin ? bubbleSpots.get(el.__pin) : undefined;
      if (spot) applySpot(el, spot);
    }
    /* Give the draft preview a normal spot too, so its stem meets the head
       at any head size. */
    if (draftEl) applySpot(draftEl, { angle: 0, scale: 1 });
    /* Position every marker that lacks a spot before the next paint, so a new
       or edited pin never flashes at its default spot first. placeBubbles
       re-checks the remembered spots and only moves what it has to. */
    placeBubbles();
  }
  renderedClusterKey = clusterKey();
}

/**
 * @param {number[]} indices
 * @param {number} x
 * @param {number} y
 * @returns {ClusterWrapper}
 */
function buildCluster(indices, x, y) {
  const wrap = /** @type {ClusterWrapper} */ (document.createElement('div'));
  wrap.className = 'cluster-wrap';
  wrap.style.left = `${x * 100}%`;
  wrap.style.top = `${y * 100}%`;
  const leaders = document.createElement('span');
  leaders.className = 'cluster__leaders';
  leaders.setAttribute('aria-hidden', 'true');
  wrap.append(leaders);
  const button = /** @type {ClusterElement} */ (document.createElement('button'));
  button.type = 'button';
  button.className = 'cluster';
  const aria = clusterAriaLabel(state.pins, indices);
  button.setAttribute('aria-label', aria);
  button.title = 'Zoom in to separate pins';
  const filter = state.circuitFilter;
  const groups = formatClusterGroups(state.pins, indices);
  const matched = !filter || groups.some((group) => circuitKey(group.colour) === filter);
  if (filter && !matched) wrap.classList.add('is-filtered-out');
  /** @type {ClusterToken[]} */
  const tokens = [];
  for (const group of groups) {
    const groupEl = document.createElement('span');
    groupEl.className = 'cluster__group';
    if (filter && matched && circuitKey(group.colour) !== filter) groupEl.classList.add('is-filtered-out');
    const dot = document.createElement('span');
    dot.className = 'cluster__dot';
    dot.setAttribute('aria-hidden', 'true');
    dot.style.background = lookFor(colourFor(group.colour)).bg;
    groupEl.append(dot);
    for (const entry of group.entries) {
      const token = document.createElement('span');
      token.className = `cluster__token cluster__token--${entry.kind}`;
      if (entry.kind === 'tag') {
        token.innerHTML = TAG_SVG;
        token.setAttribute('aria-hidden', 'true');
      } else {
        token.textContent = entry.text;
      }
      groupEl.append(token);
      tokens.push({ el: token, groupEl, count: entry.count });
    }
    button.append(groupEl);
  }
  if (filter && !matched) button.classList.add('is-filtered-out');
  const tail = document.createElement('span');
  tail.className = 'cluster__more';
  tail.hidden = true;
  tail.setAttribute('aria-hidden', 'true');
  button.append(tail);
  button.__clusterTokens = tokens;
  button.__clusterTail = tail;
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    if (state.picking) return;
    expandCluster(indices);
  });
  wrap.append(button);
  wrap.__clusterPill = button;
  wrap.__clusterLeaders = leaders;
  wrap.__clusterX = x;
  wrap.__clusterY = y;
  wrap.__clusterIndices = indices;
  return wrap;
}

function placeClusterPills() {
  if (state.pinMode !== 'pin') return;
  const stage = els.stage.getBoundingClientRect();
  if (!stage.width || !stage.height) return;
  const view = els.viewport.getBoundingClientRect();
  const dots = state.pins.map((pin) => ({
    x: stage.left + pin.x * stage.width,
    y: stage.top + pin.y * stage.height,
  }));
  /** @type {Rect[]} */
  const occupied = [];
  for (const raw of els.markers.querySelectorAll('.pin:not([hidden]) .pin__bubble')) {
    const rect = raw.getBoundingClientRect();
    if (rect.width && rect.height)
      occupied.push({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom });
  }
  const filter = state.circuitFilter;
  for (const raw of els.markers.querySelectorAll('.cluster-wrap')) {
    const wrap = /** @type {ClusterWrapper} */ (raw);
    const pill = wrap.__clusterPill;
    const leaders = wrap.__clusterLeaders;
    const indices = wrap.__clusterIndices;
    if (!pill || !leaders || !indices) continue;
    const x = wrap.__clusterX ?? 0.5;
    const y = wrap.__clusterY ?? 0.5;
    const anchor = { x: stage.left + x * stage.width, y: stage.top + y * stage.height };
    const bw = pill.offsetWidth || 44;
    const bh = pill.offsetHeight || 44;
    const choice = choosePillSpot({
      anchor,
      bw,
      bh,
      view,
      dots,
      occupied,
      stage,
      wallGrid: world.wallGrid,
      mapWidth: MAP.w,
    });
    pill.style.left = `${choice.dx}px`;
    pill.style.top = `${choice.dy}px`;
    occupied.push(choice.box);

    leaders.replaceChildren();
    for (const index of indices) {
      const pin = state.pins[index];
      if (!pin) continue;
      const look = lookFor(colourFor(pin.colour));
      const dx = (pin.x - x) * stage.width;
      const dy = (pin.y - y) * stage.height;
      const dim = Boolean(filter) && circuitKey(pin.colour) !== filter;
      const vx = choice.dx - dx;
      const vy = choice.dy - dy;
      const length = Math.hypot(vx, vy);
      if (length > 0.5) {
        const leader = document.createElement('span');
        leader.className = `cluster__leader${dim ? ' is-filtered-out' : ''}`;
        leader.style.left = `${dx - 1}px`;
        leader.style.top = `${dy - length}px`;
        leader.style.height = `${length}px`;
        leader.style.setProperty('--pin-bg', look.bg);
        leader.style.transform = `rotate(${(Math.atan2(vx, -vy) * 180) / Math.PI}deg)`;
        leaders.append(leader);
      }
      const spot = document.createElement('span');
      spot.className = `cluster__spot${dim ? ' is-filtered-out' : ''}`;
      spot.style.left = `${dx}px`;
      spot.style.top = `${dy}px`;
      spot.style.setProperty('--pin-bg', look.bg);
      leaders.append(spot);
    }
  }
}

/** @param {ClusterElement} button */
function truncateCluster(button) {
  const tokens = button.__clusterTokens || [];
  const tail = button.__clusterTail;
  if (!tokens.length || !tail || button.offsetWidth <= CLUSTER_MAX_WIDTH) return;
  let shown = tokens.length;
  let remaining = 0;
  while (shown > 1 && button.offsetWidth > CLUSTER_MAX_WIDTH) {
    shown -= 1;
    const token = tokens[shown];
    token.el.hidden = true;
    remaining += token.count;
    tail.hidden = false;
    tail.textContent = `+${remaining}`;
    const groupTokens = tokens.filter((item) => item.groupEl === token.groupEl);
    if (groupTokens.every((item) => item.el.hidden)) token.groupEl.hidden = true;
  }
}

/** @param {number[]} indices */
function expandCluster(indices) {
  const members = indices.map((index) => state.pins[index]).filter(Boolean);
  if (members.length < 2 || !state.baseW || !state.baseH) return;
  if (state.clusterChooser) closeClusterChooser();
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const pin of members) {
    minX = Math.min(minX, pin.x);
    maxX = Math.max(maxX, pin.x);
    minY = Math.min(minY, pin.y);
    maxY = Math.max(maxY, pin.y);
  }
  let minDistance = Infinity;
  for (let i = 0; i < members.length; i += 1) {
    for (let j = i + 1; j < members.length; j += 1) {
      const dx = (members[i].x - members[j].x) * state.baseW * state.zoom;
      const dy = (members[i].y - members[j].y) * state.baseH * state.zoom;
      minDistance = Math.min(minDistance, Math.hypot(dx, dy));
    }
  }
  const targetSeparation = CLUSTER_DISTANCE + 12;
  const neededZoom = minDistance > 0 ? state.zoom * (targetSeparation / minDistance) : MAX_ZOOM;
  const targetZoom = Math.min(MAX_ZOOM, Math.max(state.zoom * 1.5, neededZoom));
  const fallback = minDistance <= 0 || minDistance * (MAX_ZOOM / state.zoom) < CLUSTER_DISTANCE;
  centreOn((minX + maxX) / 2, (minY + maxY) / 2, targetZoom, true);
  renderMarkers();
  clearTimeout(clusterFallbackTimer);
  if (fallback) {
    clusterFallbackTimer = setTimeout(
      () => {
        const still = indices.filter((index) => state.pins[index]);
        if (
          still.length < 2 ||
          (state.selected !== null && still.includes(state.selected)) ||
          state.picking ||
          state.composing ||
          !clusteringActive()
        ) {
          return;
        }
        openClusterChooser(still);
      },
      reduceMotion.matches ? 0 : 660,
    );
  }
}

export function scheduleClusters(delay = 0) {
  if (!clusteringActive()) return;
  if (clusterTimer) clearTimeout(clusterTimer);
  clusterTimer = setTimeout(
    () => {
      clusterTimer = 0;
      if (!clusteringActive()) return;
      if (els.stage.classList.contains('is-animating')) {
        scheduleClusters(300);
        return;
      }
      if (clusterKey() === renderedClusterKey) return;
      renderMarkers();
    },
    reduceMotion.matches ? 0 : delay,
  );
}

/**
 * @param {Pin} pin
 * @param {{ draft: boolean, index?: number | null }} options
 * @returns {PinElement}
 */
export function buildPin(pin, { draft, index = null }) {
  const look = lookFor(colourFor(pin.colour));
  const area = cap(areaNameAt(pin.x, pin.y));
  const number = pin.number || '';
  const selected = !draft && index === state.selected;
  const el = /** @type {PinElement} */ (document.createElement(draft ? 'span' : 'button'));
  el.className = `pin${draft ? ' pin--draft' : ''}`;
  if (!draft) {
    /** @type {HTMLButtonElement} */ (el).type = 'button';
    if (selected) el.classList.add('is-selected');
    if (pin.done) el.classList.add('is-done');
    el.setAttribute(
      'aria-label',
      `${look.label}${number ? ` ${number}` : ''} pin at ${area}${selected ? ', selected' : ''}${pin.done ? ', done' : ''}.`,
    );
    el.addEventListener('click', (event) => {
      event.stopPropagation();
      if (state.picking) return; // pins are not targets while a spot is being chosen
      if (index === null) return;
      selectPin(index, { focus: true });
    });
  } else {
    el.setAttribute('aria-hidden', 'true');
  }

  el.style.left = `${pin.x * 100}%`;
  el.style.top = `${pin.y * 100}%`;
  el.style.setProperty('--pin-bg', look.bg);
  el.style.setProperty('--pin-ink', look.ink);

  const bubble = document.createElement('span');
  bubble.className = 'pin__bubble';
  if (number) {
    const digits = document.createElement('span');
    digits.className = 'pin__num';
    digits.textContent = number;
    bubble.append(digits);
  } else {
    bubble.innerHTML = TAG_SVG;
  }
  if (pin.done) {
    const tick = document.createElement('span');
    tick.className = 'pin__tick';
    tick.innerHTML = DONE_TICK_SVG;
    bubble.append(tick);
  }

  const stem = document.createElement('span');
  stem.className = 'pin__stem';

  const dot = document.createElement('span');
  dot.className = 'pin__dot';

  el.append(bubble, stem, dot);

  return el;
}

/* ---------------------------------------------------- wall-aware markers --- */

/* The plan has no furniture or decoration: every <path> is a wall or room
   outline, every <text> is an area label. So the walls are exactly the paths,
   and their centre lines can be lifted once at boot to keep the floating
   marker bubbles clear of the ink. */
export let bubblesTimer = 0;
/* A chosen marker spot is remembered per pin as an angle and leader scale,
   so a re-render or a selection change can reapply it exactly — and so a
   marker only moves when it actually has to. */
/** @type {WeakMap<Pin, StoredSpot>} */
export let bubbleSpots = new WeakMap();
export let spotOrder = 0;

export function buildWalls() {
  const svg = document.querySelector('#plan svg');
  if (!svg) return null;
  const vb = (svg.getAttribute('viewBox') || '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const vx = vb[0] || 0;
  const vy = vb[1] || 0;
  const vw = vb[2];
  const vh = vb[3];
  if (!vw || !vh) return null;

  const n = WALL_CELLS;
  const cells = new Map();
  let count = 0;

  /**
   * @param {number} ax
   * @param {number} ay
   * @param {number} bx
   * @param {number} by
   */
  const add = (ax, ay, bx, by) => {
    const seg = [ax, ay, bx, by];
    const i0 = Math.max(0, Math.floor(Math.min(ax, bx) * n));
    const i1 = Math.min(n - 1, Math.floor(Math.max(ax, bx) * n));
    const j0 = Math.max(0, Math.floor(Math.min(ay, by) * n));
    const j1 = Math.min(n - 1, Math.floor(Math.max(ay, by) * n));
    for (let i = i0; i <= i1; i += 1) {
      for (let j = j0; j <= j1; j += 1) {
        const key = `${i},${j}`;
        const list = cells.get(key);
        if (list) list.push(seg);
        else cells.set(key, [seg]);
      }
    }
    count += 1;
  };

  for (const path of svg.querySelectorAll('path')) {
    const host = path.closest('g[transform]');
    const transform = host ? host.getAttribute('transform') : null;
    const m = transform ? parseTransform(transform) : { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
    /**
     * @param {number} x
     * @param {number} y
     */
    const at = (x, y) => [(m.a * x + m.c * y + m.e - vx) / vw, (m.b * x + m.d * y + m.f - vy) / vh];

    let from = null;
    for (const [, cmd, args] of (path.getAttribute('d') || '').matchAll(/([MC])([^MC]*)/g)) {
      const n = numbersIn(args);
      if (cmd === 'M') {
        from = [n[0], n[1]];
      } else if (from) {
        for (let i = 0; i + 5 < n.length; i += 6) {
          const to = [n[i + 4], n[i + 5]];
          const a = at(from[0], from[1]);
          const b = at(to[0], to[1]);
          add(a[0], a[1], b[0], b[1]);
          from = to;
        }
      }
    }
  }

  return count ? { n, cells } : null;
}

/* Measure the pieces of a full pin marker. */
/**
 * @param {HTMLElement} el
 * @returns {PinParts|null}
 */
export function measurePin(el) {
  const bubble = /** @type {HTMLElement | null} */ (el.querySelector('.pin__bubble'));
  const stem = /** @type {HTMLElement | null} */ (el.querySelector('.pin__stem'));
  if (!bubble || !stem) return null;
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  const bw = bubble.offsetWidth;
  const bh = bubble.offsetHeight;
  if (!w || !h || !bw || !bh) return null;
  return { el, bubble, stem, w, h, bw, bh };
}

/**
 * @param {PinParts} parts
 * @param {Spot} spot
 */
export function applySpotTo(parts, spot) {
  const point = spotPoint(spot, parts.w, parts.h, parts.bw, parts.bh);
  const dx = point.x - point.dotX;
  const dy = point.y - point.dotY;

  parts.bubble.style.left = `${point.x - parts.bw / 2}px`;
  parts.bubble.style.top = `${point.y - parts.bh / 2}px`;
  parts.bubble.style.marginLeft = '0';

  parts.stem.style.left = `${point.dotX - 1}px`;
  parts.stem.style.top = 'auto';
  parts.stem.style.bottom = `${parts.h - point.dotY}px`;
  parts.stem.style.height = `${Math.hypot(dx, dy)}px`;
  parts.stem.style.marginLeft = '0';
  parts.stem.style.transformOrigin = '50% 100%';
  parts.stem.style.transform = `rotate(${(Math.atan2(dx, -dy) * 180) / Math.PI}deg)`;
  return point;
}

/**
 * @param {HTMLElement} el
 * @param {Spot} spot
 */
export function applySpot(el, spot) {
  const parts = measurePin(el);
  return parts ? applySpotTo(parts, spot) : null;
}

export function resetBubbleStyles() {
  for (const el of els.markers.querySelectorAll('.pin')) {
    const bubble = /** @type {HTMLElement | null} */ (el.querySelector('.pin__bubble'));
    const stem = /** @type {HTMLElement | null} */ (el.querySelector('.pin__stem'));
    if (bubble) {
      bubble.style.left = '';
      bubble.style.top = '';
      bubble.style.marginLeft = '';
    }
    if (stem) {
      stem.style.left = '';
      stem.style.top = '';
      stem.style.bottom = '';
      stem.style.height = '';
      stem.style.marginLeft = '';
      stem.style.transform = '';
      stem.style.transformOrigin = '';
    }
  }
}

export function scheduleBubbles(delay = 0) {
  if (bubblesTimer) clearTimeout(bubblesTimer);
  bubblesTimer = setTimeout(placeBubbles, reduceMotion.matches ? 0 : delay);
}

export function placeBubbles() {
  bubblesTimer = 0;
  if (!fullPinMode()) return;
  /* Mid-transition the pin positions are still moving; wait for the settle. */
  if (els.stage.classList.contains('is-animating')) {
    scheduleBubbles(300);
    return;
  }

  const stage = els.stage.getBoundingClientRect();
  if (!stage.width || !stage.height) {
    scheduleBubbles(60);
    return;
  }

  const view = els.viewport.getBoundingClientRect();
  /** @type {PlacementItem[]} */
  const items = [];
  for (const raw of els.markers.querySelectorAll('.pin')) {
    const el = /** @type {PinElement} */ (raw);
    if (el.classList.contains('pin--draft')) continue;
    const pin = el.__pin;
    const parts = measurePin(el);
    if (!pin || !parts) continue;
    items.push({
      pin,
      index: items.length,
      ...parts,
      rect: el.getBoundingClientRect(),
      spot: bubbleSpots.get(pin) || null,
      dot: { x: 0, y: 0 },
      center: { x: 0, y: 0, dotX: 0, dotY: 0 },
      box: { left: 0, top: 0, right: 0, bottom: 0 },
      density: 0,
    });
  }
  if (!items.length) {
    placeClusterPills();
    return;
  }

  /** @type {Point[]} */
  const dots = [];
  for (const item of items) {
    item.dot = { x: item.rect.left + item.w / 2, y: item.rect.top + item.h - 6.5 };
    dots.push(item.dot);
    const spot = item.spot || { angle: 0, scale: 1 };
    item.center = spotPoint(spot, item.w, item.h, item.bw, item.bh);
    item.box = bubbleRect(item.rect, item.center.x, item.center.y, item.bw, item.bh);
    /* Reapply a remembered spot: after switching back from dots, the inline
       offsets were cleared, and this is where they come back. */
    if (item.spot) applySpotTo(item, item.spot);
  }

  for (const item of items) {
    let density = 0;
    for (const other of items) {
      if (other === item) continue;
      const dx = other.dot.x - item.dot.x;
      const dy = other.dot.y - item.dot.y;
      density += 1 / (Math.hypot(dx, dy) + 20);
    }
    item.density = density;
  }

  /* Only markers that are new or actually overlapping may move. Everything
     else keeps the spot it already had, so selecting a pin never shuffles the
     board. */
  /** @type {Set<PlacementItem>} */
  const moving = new Set();
  for (const item of items) if (!item.spot) moving.add(item);

  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      const a = items[i];
      const b = items[j];
      if (!overlaps(a.box, b.box, 2)) continue;
      if (!a.spot && !b.spot) {
        moving.add(a);
        moving.add(b);
      } else if (!a.spot) moving.add(a);
      else if (!b.spot) moving.add(b);
      else moving.add(a.spot.order <= b.spot.order ? a : b);
    }
  }

  /** @type {Rect[]} */
  const occupied = items.filter((item) => !moving.has(item)).map((item) => item.box);

  const queue = [...moving];
  queue.sort((a, b) => {
    if (!a.spot && b.spot) return -1;
    if (a.spot && !b.spot) return 1;
    if (!a.spot) {
      if (a.index === state.selected) return -1;
      if (b.index === state.selected) return 1;
      return b.density - a.density || a.index - b.index;
    }
    if (!b.spot) return 0;
    return a.spot.order - b.spot.order;
  });

  let nextOrder = spotOrder;
  for (const item of queue) {
    const choice = chooseBubbleSpot({
      rect: item.rect,
      w: item.w,
      h: item.h,
      bw: item.bw,
      bh: item.bh,
      view,
      dots,
      occupied,
      stage,
      wallGrid: world.wallGrid,
      mapWidth: MAP.w,
    });

    const spot = { angle: choice.angle, scale: choice.scale, order: nextOrder };
    nextOrder += 1;
    bubbleSpots.set(item.pin, spot);
    item.spot = spot;
    applySpotTo(item, spot);
    item.box = choice.box;
    occupied.push(choice.box);
  }
  spotOrder = nextOrder;
  placeClusterPills();
}

/* Forget every remembered spot and lay the whole board out from scratch. */
export function tidyMarkers() {
  bubbleSpots = new WeakMap();
  spotOrder = 0;
  renderMarkers();
  placeBubbles();
  toast('Markers tidied');
}
