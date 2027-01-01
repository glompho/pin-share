import { colourFor } from './board.mjs';
import { t } from './copy.mjs';
import { areaNameAt, cap, circuitKey, els, lookFor, pinTitle, reduceMotion, state, world } from './core.mjs';
import { toast } from './feedback.mjs';
import {
  bubbleRect,
  chooseBubbleSpot,
  DOT_DROP,
  numbersIn,
  overlaps,
  parseTransform,
  spotPoint,
  WALL_CELLS,
} from './geometry.mjs';
import { MAP } from './plan-data.mjs';
import { selectPin } from './runtime.mjs';

/**
 * Marker rendering, wall-aware bubble placement and the wall grid.
 */

/**
 * @typedef {import('./types.js').Pin} Pin
 * @typedef {import('./geometry.mjs').Point} Point
 * @typedef {import('./geometry.mjs').Rect} Rect
 * @typedef {HTMLElement & { __pin?: Pin }} PinElement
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

const TAG_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 4.5h8l7 7-8 8-7-7v-8Z"/><circle cx="8.5" cy="8.5" r="1.2"/></svg>';

/* Done tick for a map marker: an ink underlay plus a white tick on top, so the
   outline matches the white-fill + ink-stroke weight of the number. */
const DONE_TICK_SVG =
  '<svg viewBox="0 0 18 18" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="pin__tick-ink" d="M4 9.5 7.3 12.8 14 5.5" stroke-width="5"/><path class="pin__tick-fill" d="M4 9.5 7.3 12.8 14 5.5" stroke-width="2.4"/></svg>';

export function renderMarkers() {
  const frag = document.createDocumentFragment();
  /** @type {PinElement[]} */
  const built = [];
  const filter = state.circuitFilter;
  state.pins.forEach((pin, index) => {
    const el = buildPin(pin, { draft: false, index });
    el.__pin = pin;
    if (filter) el.classList.add(circuitKey(pin.colour) === filter ? 'is-filter-match' : 'is-filtered-out');
    built.push(el);
    frag.append(el);
  });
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

  /* Put every remembered marker back before the next paint. Rebuilding the
     nodes is unavoidable (selection changes classes), but this way a pin's
     bubble never flickers to its default spot first. Dots/tiny modes use
     their own CSS, so only full pins carry the inline offsets. */
  if (state.pinMode === 'pin') {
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
}

/**
 * @param {Pin} pin
 * @param {{ draft: boolean, index?: number | null }} options
 * @returns {PinElement}
 */
function buildPin(pin, { draft, index = null }) {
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
      t('card.pinAria', {
        title: pinTitle(look, number),
        area,
        selected: selected ? t('card.pinAriaSelected') : '',
        done: pin.done ? t('card.pinAriaDone') : '',
      }),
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
let bubblesTimer = 0;
/* A chosen marker spot is remembered per pin as an angle and leader scale,
   so a re-render or a selection change can reapply it exactly — and so a
   marker only moves when it actually has to. */
/** @type {WeakMap<Pin, StoredSpot>} */
let bubbleSpots = new WeakMap();
let spotOrder = 0;

/* Wait for a camera transition to settle before measuring marker positions,
   and retry shortly if the stage has no layout yet. */
const BUBBLE_RECHECK_MS = 300;
const BUBBLE_RETRY_MS = 60;
const DENSITY_FALLOFF = 20;
const BUBBLE_OVERLAP_MARGIN = 2;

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
function measurePin(el) {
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
function applySpotTo(parts, spot) {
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
function applySpot(el, spot) {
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

/**
 * @param {PlacementItem[]} items
 */
function computeDensities(items) {
  for (const item of items) {
    let density = 0;
    for (const other of items) {
      if (other === item) continue;
      const dx = other.dot.x - item.dot.x;
      const dy = other.dot.y - item.dot.y;
      density += 1 / (Math.hypot(dx, dy) + DENSITY_FALLOFF);
    }
    item.density = density;
  }
}

/**
 * Markers that are new or overlapping may move; everything else keeps its
 * remembered spot.
 * @param {PlacementItem[]} items
 * @returns {Set<PlacementItem>}
 */
function movingItems(items) {
  /** @type {Set<PlacementItem>} */
  const moving = new Set();
  for (const item of items) if (!item.spot) moving.add(item);

  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      const a = items[i];
      const b = items[j];
      if (!overlaps(a.box, b.box, BUBBLE_OVERLAP_MARGIN)) continue;
      if (!a.spot && !b.spot) {
        moving.add(a);
        moving.add(b);
      } else if (!a.spot) moving.add(a);
      else if (!b.spot) moving.add(b);
      else moving.add(a.spot.order <= b.spot.order ? a : b);
    }
  }
  return moving;
}

export function placeBubbles() {
  bubblesTimer = 0;
  if (state.pinMode !== 'pin') return;
  /* Mid-transition the pin positions are still moving; wait for the settle. */
  if (els.stage.classList.contains('is-animating')) {
    scheduleBubbles(BUBBLE_RECHECK_MS);
    return;
  }

  const stage = els.stage.getBoundingClientRect();
  if (!stage.width || !stage.height) {
    scheduleBubbles(BUBBLE_RETRY_MS);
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
  if (!items.length) return;

  /** @type {Point[]} */
  const dots = [];
  for (const item of items) {
    item.dot = { x: item.rect.left + item.w / 2, y: item.rect.top + item.h - DOT_DROP };
    dots.push(item.dot);
    const spot = item.spot || { angle: 0, scale: 1 };
    item.center = spotPoint(spot, item.w, item.h, item.bw, item.bh);
    item.box = bubbleRect(item.rect, item.center.x, item.center.y, item.bw, item.bh);
    /* Reapply a remembered spot: after switching back from dots, the inline
       offsets were cleared, and this is where they come back. */
    if (item.spot) applySpotTo(item, item.spot);
  }

  computeDensities(items);
  const moving = movingItems(items);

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
}

/* Forget every remembered spot and lay the whole board out from scratch. */
export function tidyMarkers() {
  bubbleSpots = new WeakMap();
  spotOrder = 0;
  renderMarkers();
  placeBubbles();
  toast(t('markers.tidied'));
}
