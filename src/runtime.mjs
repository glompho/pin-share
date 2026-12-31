import { colourFor, problemOrder } from './board.mjs';
import { orderClusterIndices } from './clusters.mjs';
import {
  areaNameAt,
  cap,
  circuitKey,
  clamp,
  els,
  lookFor,
  mobileQuery,
  reduceMotion,
  state,
  writeHash,
} from './core.mjs';
import { toast } from './feedback.mjs';
import {
  boardTitle,
  currentCollection,
  formatCreatedDate,
  formatFullDate,
  pinCount,
  saveCurrentCollection,
} from './persistence.mjs';
import { MAP } from './plan-data.mjs';

/**
 * View/camera, render orchestration, selection, settings and card/delete
 * actions. Feature callbacks (markers, history) are installed by app.js so this
 * module never imports feature modules.
 *
 * @typedef {import('./types.js').Pin} Pin
 * @typedef {'pin'|'separate'|'dot'|'tiny'} PinMode
 */

/**
 * @typedef {{
 *   renderMarkers?: () => void,
 *   scheduleBubbles?: (delay?: number) => void,
 *   scheduleClusters?: (delay?: number) => void,
 *   placeBubbles?: () => void,
 *   resetBubbleStyles?: () => void,
 *   commit?: (label: string) => void,
 *   undo?: () => void,
 * }} Hooks
 */
/** @type {Hooks} */
const hooks = {};

/**
 * @param {Hooks} next
 * @returns {void}
 */
export function installHooks(next) {
  Object.assign(hooks, next);
}

/* ------------------------------------------------------------- constants --- */

export const MAX_ZOOM = 6;

export const LABELS_KEY = 'pinboard.labels.v1';

export const SNAP_KEY = 'pinboard.snap.v1';

export const CARD_KEY = 'pinboard.card.v1';

/* ------------------------------------------------------------------ view --- */

export function chromeHeight() {
  const card = els.card.hidden ? 0 : els.card.offsetHeight;
  const note = els.boardNote.hidden ? 0 : els.boardNote.offsetHeight;
  const pick = els.pickbar.hidden ? 0 : els.pickbar.offsetHeight;
  return Math.max(card, note, pick);
}

/** @type {HTMLDivElement | null} */
let safeAreaProbe = null;

/** @type {{ key: string, top: number, right: number, bottom: number, left: number } | null} */
let safeAreaCache = null;

window.addEventListener('resize', () => {
  safeAreaCache = null;
});

/**
 * Read the browser's safe-area insets through a hidden padded probe. Cached
 * until the viewport changes so pan and zoom gestures do not force layout.
 *
 * @param {number} vw
 * @param {number} vh
 * @returns {{ top: number, right: number, bottom: number, left: number }}
 */
function safeAreaInsets(vw, vh) {
  const key = `${vw}x${vh}`;
  if (safeAreaCache?.key === key) return safeAreaCache;
  if (!safeAreaProbe) {
    safeAreaProbe = document.createElement('div');
    safeAreaProbe.className = 'safe-area-probe';
    safeAreaProbe.setAttribute('aria-hidden', 'true');
    document.body.append(safeAreaProbe);
  }
  const style = getComputedStyle(safeAreaProbe);
  safeAreaCache = {
    key,
    top: parseFloat(style.paddingTop) || 0,
    right: parseFloat(style.paddingRight) || 0,
    bottom: parseFloat(style.paddingBottom) || 0,
    left: parseFloat(style.paddingLeft) || 0,
  };
  return safeAreaCache;
}

export function insets() {
  const vw = els.viewport.clientWidth;
  const vh = els.viewport.clientHeight;
  const safe = safeAreaInsets(vw, vh);
  if (mobileQuery.matches) {
    return {
      top: 14 + safe.top,
      right: 12 + safe.right,
      bottom: chromeHeight() + 22 + safe.bottom,
      left: 12 + safe.left,
      vw,
      vh,
    };
  }
  return {
    top: 24 + safe.top,
    right: 24 + safe.right,
    bottom: 24 + safe.bottom,
    left: 24 + safe.left,
    vw,
    vh,
  };
}

export function fitBase() {
  const i = insets();
  const availW = Math.max(140, i.vw - i.left - i.right);
  const availH = Math.max(160, i.vh - i.top - i.bottom);
  const k = Math.min(availW / MAP.w, availH / MAP.h);
  state.baseW = MAP.w * k;
  state.baseH = MAP.h * k;
  els.stage.style.width = `${state.baseW}px`;
  els.stage.style.height = `${state.baseH}px`;
}

export function screenCentre() {
  const i = insets();
  return {
    x: i.left + Math.max(0, i.vw - i.left - i.right) / 2,
    y: i.top + Math.max(0, i.vh - i.top - i.bottom) / 2,
  };
}

export function apply() {
  els.stage.style.transform = `translate(${state.tx}px, ${state.ty}px) scale(${state.zoom})`;
  els.stage.style.setProperty('--pin-scale', String(1 / state.zoom));
  /* While the plan sits at fit, zooming is a no-op beyond fit — so the
     zoom controls stay out of the way until the view is actually zoomed in. */
  document.body.classList.toggle('is-zoomed', state.zoom > 1.001);
  if (!els.stage.classList.contains('is-animating')) {
    hooks.scheduleBubbles?.(120);
    hooks.scheduleClusters?.(120);
  }
}

export function clampPan() {
  const i = insets();
  const w = state.baseW * state.zoom;
  const h = state.baseH * state.zoom;
  const availW = i.vw - i.left - i.right;
  const availH = i.vh - i.top - i.bottom;

  if (w <= availW) state.tx = i.left + (availW - w) / 2;
  else state.tx = clamp(state.tx, i.vw - i.right - w, i.left);

  if (h <= availH) state.ty = i.top + (availH - h) / 2;
  else state.ty = clamp(state.ty, i.vh - i.bottom - h, i.top);
}

/**
 * @param {number} cx
 * @param {number} cy
 * @param {number} zoom
 * @param {boolean} animate
 */
export function centreOn(cx, cy, zoom, animate) {
  state.zoom = clamp(zoom, 1, MAX_ZOOM);
  fitBase();
  const centre = screenCentre();
  state.tx = centre.x - cx * state.baseW * state.zoom;
  state.ty = centre.y - cy * state.baseH * state.zoom;
  clampPan();
  if (animate) animateTransform();
  else apply();
}

export let animTimer = 0;

export function animateTransform() {
  clearTimeout(animTimer);
  if (reduceMotion.matches) {
    els.stage.classList.remove('is-animating');
    apply();
    hooks.scheduleBubbles?.();
    hooks.scheduleClusters?.();
    return;
  }
  els.stage.classList.add('is-animating');
  apply();
  animTimer = setTimeout(() => {
    els.stage.classList.remove('is-animating');
    hooks.scheduleBubbles?.();
    hooks.scheduleClusters?.();
  }, 640);
}

/**
 * @param {Pin} pin
 * @param {number} zoom
 * @param {boolean} animate
 */
export function focusPin(pin, zoom, animate) {
  centreOn(pin.x, pin.y, zoom, animate);
  hooks.renderMarkers?.();
}

/* Open on the whole board: one pin zooms in, several fit their bounds. */
/** @param {boolean} animate */
export function focusBoard(animate) {
  if (!state.pins.length) return;
  if (state.pins.length === 1) {
    focusPin(state.pins[0], 1.45, animate);
    return;
  }
  fitBase();
  const xs = state.pins.map((pin) => pin.x);
  const ys = state.pins.map((pin) => pin.y);
  const pad = 0.06;
  const minX = Math.max(0, Math.min(...xs) - pad);
  const maxX = Math.min(1, Math.max(...xs) + pad);
  const minY = Math.max(0, Math.min(...ys) - pad);
  const maxY = Math.min(1, Math.max(...ys) + pad);
  const i = insets();
  const availW = Math.max(80, i.vw - i.left - i.right);
  const availH = Math.max(80, i.vh - i.top - i.bottom);
  const zoom = clamp(
    Math.min(availW / Math.max(1, (maxX - minX) * state.baseW), availH / Math.max(1, (maxY - minY) * state.baseH)),
    1,
    1.6,
  );
  centreOn((minX + maxX) / 2, (minY + maxY) / 2, zoom, animate);
}

export function relayout() {
  const centre = screenCentre();
  const cx = state.baseW ? (centre.x - state.tx) / (state.baseW * state.zoom) : 0.5;
  const cy = state.baseH ? (centre.y - state.ty) / (state.baseH * state.zoom) : 0.5;
  fitBase();
  const next = screenCentre();
  state.tx = next.x - cx * state.baseW * state.zoom;
  state.ty = next.y - cy * state.baseH * state.zoom;
  clampPan();
  apply();
}

/**
 * @param {number} px
 * @param {number} py
 * @param {number} factor
 */
export function zoomAt(px, py, factor) {
  const next = clamp(state.zoom * factor, 1, MAX_ZOOM);
  if (Math.abs(next - state.zoom) < 0.0005) return;
  /* A wheel or pinch that is already at fit zooms in, which brings the zoom
     controls back; reveal them a beat later so the gesture feels untouched. */
  if (state.zoom <= 1.001 && next > state.zoom) nudgeZoomControls();
  const k = next / state.zoom;
  state.tx = px - (px - state.tx) * k;
  state.ty = py - (py - state.ty) * k;
  state.zoom = next;
  clampPan();
  apply();
}

/* ------------------------------------------------------------ zoom reveal --- */

/* The zoom controls are hidden while the plan sits at fit. A pinch, wheel or
   key that starts to zoom from there peeks them in for a moment, after which
   the zoomed-in state itself keeps them on screen. */
export let zoomPeekTimer = 0;

export function scheduleZoomPeekEnd() {
  clearTimeout(zoomPeekTimer);
  zoomPeekTimer = setTimeout(
    () => {
      clearTimeout(zoomPeekTimer);
      zoomPeekTimer = 0;
      document.body.classList.remove('is-zoom-peek');
    },
    reduceMotion.matches ? 0 : 2200,
  );
}

export function nudgeZoomControls() {
  document.body.classList.add('is-zoom-peek');
  scheduleZoomPeekEnd();
}

export function endZoomPeek() {
  if (!zoomPeekTimer) return;
  clearTimeout(zoomPeekTimer);
  zoomPeekTimer = 0;
  document.body.classList.remove('is-zoom-peek');
}

/** @param {number} factor */
export function zoomFromCentre(factor) {
  const rect = els.viewport.getBoundingClientRect();
  const i = insets();
  const px = i.left + (rect.width - i.left - i.right) / 2;
  const py = i.top + (rect.height - i.top - i.bottom) / 2;
  const next = clamp(state.zoom * factor, 1, MAX_ZOOM);
  if (next <= 1 && state.zoom <= 1) nudgeZoomControls();
  const k = next / state.zoom;
  state.tx = px - (px - state.tx) * k;
  state.ty = py - (py - state.ty) * k;
  state.zoom = next;
  clampPan();
  animateTransform();
}

/* Which of the three annotation panels owns the margin note. One is shown at
   a time: the pin card, the collection note, or picking/composing; the Details
   button brings back whichever card state.details collapsed. */
export function panelStates() {
  const hasPins = state.pins.length > 0;
  const hasSelection = hasPins && state.selected !== null;
  const busy = state.picking || state.composing;
  return {
    hasPins,
    hasSelection,
    busy,
    card: hasSelection && state.details && !busy,
    cardShow: !busy && !state.details && (hasSelection || hasPins),
    boardNote: !busy && !hasSelection && (!hasPins || state.details),
  };
}

export function render() {
  if (state.circuitFilter && !state.pins.some((pin) => circuitKey(pin.colour) === state.circuitFilter)) {
    state.circuitFilter = null;
  }
  /* Any redraw changes what the menu was opened over: close it first. */
  if (!els.cardMenu.hidden) closeCardMenu();
  resetClearDone();
  hooks.renderMarkers?.();
  renderCard();
  const { hasPins, hasSelection, busy, card, cardShow, boardNote } = panelStates();
  const chooser = Boolean(state.clusterChooser);
  els.card.hidden = !card || chooser;
  els.cardShow.hidden = !cardShow || chooser;
  els.boardNote.hidden = !boardNote || chooser;
  els.clusterChooser.hidden = !chooser;
  if (chooser) renderClusterChooser();
  const showCollection = !hasSelection;
  const showLabel = showCollection ? 'Show collection details' : 'Show pin details';
  els.cardShow.setAttribute('aria-label', showLabel);
  els.cardShow.title = showLabel;
  els.cardShow.setAttribute('aria-controls', showCollection ? 'boardNote' : 'card');
  renderBoardNote();
  /* The chevron puts the whole card away; the icon brings it back whole. */
  els.cardHide.setAttribute('aria-label', 'Hide pin details');
  els.cardHide.title = 'Hide pin details';
  els.dropBtn.hidden = hasPins;
  els.boardAdd.hidden = !hasPins;
  els.boardHide.hidden = !hasPins;
  els.addBtn.hidden = !hasPins;
  syncTidy();
  const canStep = hasSelection && state.pins.length > 1;
  els.prevPin.hidden = !canStep;
  els.nextPin.hidden = !canStep;
  els.problemsBtn.hidden = state.pins.length < 2;
  if (canStep) els.pinPos.textContent = `${/** @type {number} */ (state.selected) + 1} / ${state.pins.length}`;
  els.cardDetails.hidden = state.cardView !== 'details';
  els.cardList.hidden = state.cardView !== 'list';
  const listing = state.cardView === 'list';
  els.circuitFilter.hidden = !listing;
  els.problemTools.hidden = !listing;
  els.problemProgress.hidden = !listing;
  els.problemSort.value = state.problemSort;
  els.hideDoneBtn.setAttribute('aria-pressed', String(state.hideDone));
  els.pinDoneBtn.hidden = listing || !hasSelection;
  if (hasSelection && state.selected !== null) {
    const done = Boolean(state.pins[state.selected]?.done);
    els.pinDoneBtn.setAttribute('aria-pressed', String(done));
    const doneLabel = done ? 'Mark pin not done' : 'Mark pin done';
    els.pinDoneBtn.setAttribute('aria-label', doneLabel);
    els.pinDoneBtn.title = doneLabel;
  }
  els.problemsBtn.setAttribute('aria-pressed', String(listing));
  els.problemsBtn.setAttribute('aria-label', `All problems (${state.pins.length})`);
  els.problemsBtn.title = listing ? 'Back to pin details' : 'All problems';
  /* Move and Delete act on a spot: they drop out while picking or editing. */
  const menuAllowed = hasSelection && state.details && !listing && !busy;
  els.cardMenuBtn.hidden = !menuAllowed;
  els.editBtn.hidden = listing;
  els.moveBtn.hidden = listing;
  els.deleteBtn.hidden = listing;
  document.body.classList.toggle('is-picking', state.picking);
  els.pickbar.hidden = !state.picking || state.composing;
  els.pickCancel.textContent = state.addingNext ? 'Done' : 'Cancel';

  if (listing) {
    renderProblemProgress();
    renderCircuitFilter();
    renderProblems();
  }
  els.markers.classList.toggle('markers--dense', state.pins.length > 8);

  const boardName = boardTitle();
  const pinTotal = state.pins.length;
  if (!currentCollection() && pinTotal === 0) {
    document.title = 'Works Pins — The Climbing Works';
  } else if (pinTotal === 1 && hasSelection) {
    const pin = state.pins[/** @type {number} */ (state.selected)];
    const area = cap(areaNameAt(pin.x, pin.y));
    document.title = `${boardName} · ${pin.caption || area} — Works Pins`;
  } else if (pinTotal > 0) {
    document.title = `${boardName} · ${pinTotal} ${pinTotal === 1 ? 'pin' : 'pins'} — Works Pins`;
  } else {
    document.title = `${boardName} — Works Pins`;
  }

  updateChromeVar();
}

/**
 * @param {HTMLElement} el
 * @param {string} name
 */
export function replayClass(el, name) {
  el.classList.remove(name);
  void el.offsetWidth;
  el.classList.add(name);
}

export function renderBoardNote() {
  const title = boardTitle();
  els.boardName.textContent = title;
  els.boardName.setAttribute('aria-label', `Rename collection: ${title}`);
  els.boardName.title = `Rename collection: ${title}`;
  const current = currentCollection();
  els.boardCreated.textContent = current
    ? `Made ${formatCreatedDate(current.createdAt)} · ${current.pins.length ? pinCount(current) : 'Empty'}`
    : '';
  els.boardCreated.title = current ? `Made ${formatFullDate(current.createdAt)}` : '';
  els.boardCreated.hidden = !current;
}

function renderClusterChooser() {
  const indices = (state.clusterChooser || []).filter((index) => state.pins[index]);
  if (indices.length < 2) {
    state.clusterChooser = null;
    els.clusterChooser.hidden = true;
    return;
  }
  const ordered = orderClusterIndices(state.pins, indices);
  els.clusterChooserTitle.textContent = `${ordered.length} pins here`;
  const frag = document.createDocumentFragment();
  for (const index of ordered) {
    const pin = state.pins[index];
    const look = lookFor(colourFor(pin.colour));
    const area = cap(areaNameAt(pin.x, pin.y));
    const titleText = pin.number ? `${look.label} ${pin.number}` : look.label;
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'cluster-choice';
    const disc = document.createElement('span');
    disc.className = 'problem__disc';
    disc.style.setProperty('--pin-bg', look.bg);
    disc.setAttribute('aria-hidden', 'true');
    const body = document.createElement('span');
    body.className = 'problem__body';
    const title = document.createElement('span');
    title.className = 'problem__title';
    title.textContent = titleText;
    const areaEl = document.createElement('span');
    areaEl.className = 'problem__area';
    areaEl.textContent = area;
    body.append(title, areaEl);
    button.append(disc, body);
    button.addEventListener('click', () => selectPin(index, { focus: true }));
    item.append(button);
    frag.append(item);
  }
  els.clusterChooserList.replaceChildren(frag);
}

/** @param {number[]} indices */
export function openClusterChooser(indices) {
  const valid = indices.filter((index) => state.pins[index]);
  if (valid.length < 2) return;
  state.clusterChooser = valid;
  state.cardView = 'details';
  render();
  els.clusterChooser.focus({ preventScroll: true });
}

/** @param {{ focus?: boolean }} [options] */
export function closeClusterChooser({ focus = false } = {}) {
  if (!state.clusterChooser) return;
  state.clusterChooser = null;
  render();
  if (focus) els.viewport.focus({ preventScroll: true });
}

export function renderCard() {
  if (state.selected === null) return;
  const pin = state.pins[state.selected];
  if (!pin) return;

  const colour = colourFor(pin.colour);
  const look = lookFor(colour);
  const area = cap(areaNameAt(pin.x, pin.y));
  const list = state.cardView === 'list';
  const title = list ? boardTitle() : pin.number ? `${look.label} ${pin.number}` : look.label;
  const where = list ? `${state.pins.length} pins in this collection` : area;
  const caption = pin.caption || '';
  const swapped = els.cardTitle.textContent !== title || els.cardArea.textContent !== where;
  const noted = els.cardNote.textContent !== caption;

  els.cardDisc.style.setProperty('--pin-bg', look.bg);
  els.cardTitle.textContent = title;
  els.cardArea.textContent = where;
  els.cardNote.textContent = caption;
  els.cardNote.hidden = !caption;
  if (swapped) replayClass(els.cardNames, 'is-swapping');
  if (noted && caption) replayClass(els.cardNote, 'is-swapping');
  resetDelete();
}

/* Selecting a pin does not bring the card back: once it has been collapsed it
   stays out of the way, and only the Details button reopens it. The selection
   ring and the counter still follow the tap, so the board answers on its own. */
/**
 * @param {number} index
 * @param {{ focus?: boolean }} [options]
 */
export function selectPin(index, { focus = false } = {}) {
  if (!state.pins[index]) return;
  state.clusterChooser = null;
  if (state.selected !== index) {
    const pulsed = state.pins[index];
    state.pulsedPin = pulsed;
    queueMicrotask(() => {
      if (state.pulsedPin === pulsed) state.pulsedPin = null;
    });
  }
  state.selected = index;
  state.cardView = 'details';
  writeHash(state.pins);
  render();
  if (focus) focusPin(state.pins[index], Math.max(state.zoom, 1.9), true);
}

/* Walk the board from the card without opening the Problems list. */
/** @param {number} delta */
export function stepPin(delta) {
  if (state.pins.length < 2 || state.selected === null) return;
  const next = (state.selected + delta + state.pins.length) % state.pins.length;
  selectPin(next);
  focusPin(state.pins[next], Math.max(state.zoom, 1.2), true);
}

/* The card's header menu holds the occasional pin actions (Delete, Move,
   Edit) so they no longer need a permanent footer row. */
export function closeCardMenu({ focus = false } = {}) {
  const wasOpen = !els.cardMenu.hidden;
  els.cardMenu.hidden = true;
  els.cardMenuBtn.setAttribute('aria-expanded', 'false');
  if (wasOpen) resetDelete();
  if (focus && wasOpen) els.cardMenuBtn.focus({ preventScroll: true });
}

export function toggleCardMenu() {
  const opening = els.cardMenu.hidden;
  closeCardMenu();
  if (!opening) return;
  els.cardMenu.hidden = false;
  els.cardMenuBtn.setAttribute('aria-expanded', 'true');
}

export let deleteArmed = false;

export let deleteTimer = 0;

export function resetDelete() {
  deleteArmed = false;
  clearTimeout(deleteTimer);
  els.deleteBtn.textContent = 'Delete';
  els.deleteBtn.classList.remove('is-armed');
}

export function deleteSelected() {
  if (state.selected === null) return;
  if (!deleteArmed) {
    deleteArmed = true;
    els.deleteBtn.textContent = 'Delete?';
    els.deleteBtn.classList.add('is-armed');
    deleteTimer = setTimeout(resetDelete, 4000);
    return;
  }
  resetDelete();
  closeCardMenu();
  const index = state.selected;
  const removed = state.pins[index];
  if (!removed) return;
  hooks.commit?.(`delete of ${lookFor(colourFor(removed.colour)).label}${removed.number ? ` ${removed.number}` : ''}`);
  state.pins.splice(index, 1);
  state.selected = state.pins.length ? Math.min(index, state.pins.length - 1) : null;
  writeHash(state.pins);
  saveCurrentCollection();
  render();
  relayout();
  if (!state.pins.length) {
    endZoomPeek();
    centreOn(0.5, 0.5, 1, true);
    els.dropBtn.focus({ preventScroll: true });
  }
  toast('Pin deleted — Undo (or Ctrl+Z) brings it back', {
    label: 'Undo',
    run: () => {
      hooks.undo?.();
    },
  });
}

/**
 * Toggle or clear the problems-list circuit filter. Selecting another
 * circuit replaces it; passing null or the active key shows every pin again.
 *
 * @param {string|null} filter
 * @returns {void}
 */
export function setCircuitFilter(filter) {
  const next = filter && state.pins.some((pin) => circuitKey(pin.colour) === filter) ? filter : null;
  if (state.circuitFilter === next) return;
  state.circuitFilter = next;
  render();
}

/**
 * Set the problems-list sort order. Transient view state, reset when a
 * collection or link loads, like the circuit filter.
 *
 * @param {string} mode
 * @returns {void}
 */
export function setProblemSort(mode) {
  if (mode !== 'plan' && mode !== 'circuit' && mode !== 'recent') return;
  if (state.problemSort === mode) return;
  state.problemSort = mode;
  render();
}

/**
 * Toggle hiding done rows in the problems list. Transient view state, kept
 * separate from the ticks themselves.
 *
 * @param {boolean} hidden
 * @returns {void}
 */
export function setHideDone(hidden) {
  const next = Boolean(hidden);
  if (state.hideDone === next) return;
  state.hideDone = next;
  render();
}

export function renderCircuitFilter() {
  /** @type {Map<string, { key: string, label: string, bg: string, count: number }>} */
  const chips = new Map();
  for (const pin of state.pins) {
    const key = circuitKey(pin.colour);
    const existing = chips.get(key);
    if (existing) existing.count += 1;
    else {
      const look = lookFor(colourFor(pin.colour));
      chips.set(key, { key, label: look.label, bg: look.bg, count: 1 });
    }
  }

  const frag = document.createDocumentFragment();
  /**
   * @param {string|null} key
   * @param {string} label
   * @param {string} background
   * @param {number} count
   */
  const addChip = (key, label, background, count) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'filter-chip';
    button.dataset.filter = key ?? '';
    const active = state.circuitFilter === key;
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-label', key === null ? `Show all pins (${count})` : `Show only ${label} pins (${count})`);
    if (key !== null) {
      const disc = document.createElement('span');
      disc.className = 'filter-chip__disc';
      disc.setAttribute('aria-hidden', 'true');
      disc.style.setProperty('--pin-bg', background);
      button.append(disc);
    }
    const text = document.createElement('span');
    text.textContent = `${label} ${count}`;
    button.append(text);
    button.addEventListener('click', () => {
      setCircuitFilter(key === null || key === state.circuitFilter ? null : key);
    });
    frag.append(button);
  };

  addChip(null, 'All', '', state.pins.length);
  for (const chip of chips.values()) addChip(chip.key, chip.label, chip.bg, chip.count);
  els.circuitFilter.replaceChildren(frag);
}

/**
 * Toggle one pin's local done tick without touching selection or undo history.
 *
 * @param {number} index
 * @returns {void}
 */
export function togglePinDone(index) {
  const pin = state.pins[index];
  if (!pin) return;
  if (pin.done) delete pin.done;
  else pin.done = true;
  saveCurrentCollection();
  render();
}

export let clearDoneArmed = false;

export let clearDoneTimer = 0;

export function resetClearDone() {
  clearDoneArmed = false;
  clearTimeout(clearDoneTimer);
  clearDoneTimer = 0;
  els.clearDoneBtn.textContent = 'Clear done';
  els.clearDoneBtn.classList.remove('is-armed');
}

/* Clear every done tick in the current collection. Ticks are outside undo
   history, so the first click arms the button and the second clears. */
export function clearDonePins() {
  if (!clearDoneArmed) {
    clearDoneArmed = true;
    els.clearDoneBtn.textContent = 'Clear done?';
    els.clearDoneBtn.classList.add('is-armed');
    clearTimeout(clearDoneTimer);
    clearDoneTimer = setTimeout(resetClearDone, 4000);
    return;
  }
  resetClearDone();
  let changed = false;
  for (const pin of state.pins) {
    if (!pin.done) continue;
    delete pin.done;
    changed = true;
  }
  if (!changed) return;
  saveCurrentCollection();
  render();
}

function renderProblemProgress() {
  const done = state.pins.filter((pin) => pin.done).length;
  els.problemDoneCount.textContent = `${done} done`;
  els.clearDoneBtn.hidden = done === 0;
}

const DONE_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.2 4.2L19 7"/></svg>';

export function renderProblems() {
  const rows = problemOrder(state.pins, {
    circuit: state.circuitFilter,
    hideDone: state.hideDone,
    sort: state.problemSort,
  });
  const frag = document.createDocumentFragment();
  for (const { pin, index } of rows) {
    const look = lookFor(colourFor(pin.colour));
    const area = cap(areaNameAt(pin.x, pin.y));
    const titleText = pin.number ? `${look.label} ${pin.number}` : look.label;
    const item = document.createElement('li');
    item.className = `problem${index === state.selected ? ' is-selected' : ''}${pin.done ? ' is-done' : ''}`;
    const check = document.createElement('button');
    check.type = 'button';
    check.className = 'problem__check';
    check.setAttribute('role', 'checkbox');
    check.setAttribute('aria-checked', String(Boolean(pin.done)));
    check.setAttribute('aria-label', `${pin.done ? 'Mark not done' : 'Mark done'}: ${titleText}`);
    check.innerHTML = DONE_SVG;
    check.addEventListener('click', (event) => {
      event.stopPropagation();
      togglePinDone(index);
    });
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'problem__open';

    const disc = document.createElement('span');
    disc.className = 'problem__disc';
    disc.style.setProperty('--pin-bg', look.bg);

    const body = document.createElement('span');
    body.className = 'problem__body';
    const title = document.createElement('span');
    title.className = 'problem__title';
    title.textContent = titleText;
    const areaEl = document.createElement('span');
    areaEl.className = 'problem__area';
    areaEl.textContent = area;
    body.append(title, areaEl);

    open.append(disc, body);
    open.addEventListener('click', () => selectPin(index, { focus: true }));
    item.append(check, open);
    frag.append(item);
  }
  els.problemList.replaceChildren(frag);
  els.problemEmpty.hidden = rows.length > 0;
  if (!rows.length) {
    const doneHidden =
      state.hideDone &&
      state.pins.some((pin) => pin.done && (!state.circuitFilter || circuitKey(pin.colour) === state.circuitFilter));
    els.problemEmpty.textContent = doneHidden
      ? `No problems to show${state.circuitFilter ? ' in this circuit' : ''} — turn off Hide done to see them.`
      : 'No problems to show.';
  }
}

export function openProblems() {
  if (state.pins.length < 2) return;
  state.cardView = 'list';
  state.details = true;
  render();
  els.problemsBtn.focus({ preventScroll: true });
}

export function closeProblems() {
  if (state.cardView !== 'list') return;
  state.cardView = 'details';
  render();
  els.problemsBtn.focus({ preventScroll: true });
}

/* The pin counter doubles as the problems-list toggle. */
export function toggleProblems() {
  if (state.pins.length < 2) return;
  if (state.cardView === 'list') closeProblems();
  else openProblems();
}

/* The card has just two modes on a phone - whole, or tucked away behind its
   bottom-left icon - so there is no intermediate summary that looks almost
   the same as the open card. */
/** @param {boolean} visible */
export function setDetails(visible) {
  state.details = Boolean(visible);
  if (state.details) state.cardView = 'details';
  saveDetails();
  render();
  // At fit, let the plan reclaim the space; when zoomed in, leave the view alone.
  if (state.zoom < 1.001) relayout();
  const hasSelection = state.pins.length > 0 && state.selected !== null;
  const next = state.details
    ? hasSelection
      ? els.cardHide
      : els.boardAdd.hidden
        ? els.dropBtn
        : els.boardAdd
    : els.cardShow;
  next.focus({ preventScroll: true });
}

/** @param {boolean} visible */
export function setLabels(visible) {
  state.labels = Boolean(visible);
  els.stage.classList.toggle('labels-off', !state.labels);
  /* The button names the action, so its label flips with the state. */
  const label = state.labels ? 'Hide Places' : 'Show Places';
  els.labelsBtn.setAttribute('aria-pressed', String(state.labels));
  els.labelsBtn.setAttribute('aria-label', label);
  els.labelsBtn.title = label;
  els.labelsText.textContent = label;
  try {
    localStorage.setItem(LABELS_KEY, state.labels ? '1' : '0');
  } catch {
    /* storage may be unavailable */
  }
}

/* Snapping pulls a picked spot onto the nearest wall. It is on by default —
   the plan is all walls, and most spots belong on one — but a pin can also
   mark open floor, so it turns off and the choice is remembered. */
/* The picking prompt says what the tap does, not how snapping works; the
   composer names the wall when a spot settles on one. `message` overrides it
   for a caller with a reason. */
/** @param {boolean} moving */
export function pickMessage(moving) {
  return moving ? 'Tap the new spot' : 'Tap the plan to place a pin';
}

/** @param {boolean} on */
export function setSnap(on) {
  state.snap = Boolean(on);
  const label = state.snap ? 'Snap to walls: on' : 'Snap to walls: off';
  els.snapBtn.setAttribute('aria-pressed', String(state.snap));
  els.snapBtn.setAttribute('aria-label', label);
  els.snapBtn.title = label;
  els.snapText.textContent = state.snap ? 'Snap on' : 'Snap off';
  try {
    localStorage.setItem(SNAP_KEY, state.snap ? '1' : '0');
  } catch {
    /* storage may be unavailable */
  }
}

/* Whether the user left the card open survives a reload: someone who works on
   a clean map should not have to put it away again on every visit. */
export function loadDetails() {
  try {
    return localStorage.getItem(CARD_KEY) !== '0';
  } catch {
    return true;
  }
}

export function saveDetails() {
  try {
    localStorage.setItem(CARD_KEY, state.details ? '1' : '0');
  } catch {
    /* storage may be unavailable */
  }
}

export function loadSnap() {
  try {
    return localStorage.getItem(SNAP_KEY) !== '0';
  } catch {
    return true;
  }
}

/* Pin display: full pins with clusters, full pins without clusters, dots with
   clusters, or tiny unclustered dots - one button cycles through them. */
export const MODE_KEY = 'pinboard.pins.v1';

/** @type {PinMode[]} */
export const PIN_MODES = ['pin', 'separate', 'dot', 'tiny'];

export const PIN_MODE_ICONS = {
  pin: '<path d="M12 21s7-6.4 7-11a7 7 0 1 0-14 0c0 4.6 7 11 7 11Z"/><circle cx="12" cy="10" r="2.4"/>',
  separate: '<path d="M12 21s7-6.4 7-11a7 7 0 1 0-14 0c0 4.6 7 11 7 11Z"/><circle cx="12" cy="10" r="2.4"/>',
  dot: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
  tiny: '<circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none"/>',
};

export const PIN_MODE_LABELS = { pin: 'Full pins', separate: 'Separate pins', dot: 'Dots', tiny: 'Tiny pins' };

export const PIN_MODE_ARIA = {
  pin: 'Pin size: full pins, clustered',
  separate: 'Pin size: full pins, unclustered',
  dot: 'Pin size: dots, clustered',
  tiny: 'Pin size: tiny pins, unclustered',
};

export function loadPinMode() {
  try {
    const mode = localStorage.getItem(MODE_KEY);
    return PIN_MODES.includes(/** @type {PinMode} */ (mode)) ? /** @type {PinMode} */ (mode) : 'pin';
  } catch {
    return 'pin';
  }
}

export function fullPinsMode(mode = state.pinMode) {
  return mode === 'pin' || mode === 'separate';
}

/* Tidy only makes sense while markers show their full arrows; it sits first in
   the rail so showing or hiding it grows away from the anchored tools. */
export function syncTidy() {
  els.tidyBtn.hidden = state.pins.length < 2 || !fullPinsMode();
}

export function applyPinMode() {
  els.markers.classList.toggle('markers--dots', state.pinMode === 'dot');
  els.markers.classList.toggle('markers--tiny', state.pinMode === 'tiny');
  syncTidy();
  const label = PIN_MODE_ARIA[state.pinMode];
  els.pinSizeBtn.setAttribute('aria-label', label);
  els.pinSizeBtn.title = label;
  els.pinSizeBtn.dataset.mode = state.pinMode;
  els.pinSizeText.textContent = PIN_MODE_LABELS[state.pinMode];
  const icon = els.pinSizeBtn.querySelector('svg');
  if (icon) icon.innerHTML = PIN_MODE_ICONS[state.pinMode];
}

/** @param {PinMode} mode */
export function setPinMode(mode) {
  if (!PIN_MODES.includes(mode) || mode === state.pinMode) return;
  state.pinMode = mode;
  applyPinMode();
  hooks.renderMarkers?.();
  if (!fullPinsMode()) hooks.resetBubbleStyles?.();
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    /* storage may be unavailable */
  }
}

export function cyclePinMode() {
  const next = PIN_MODES[(PIN_MODES.indexOf(state.pinMode) + 1) % PIN_MODES.length];
  setPinMode(next);
}

export function loadLabels() {
  try {
    return localStorage.getItem(LABELS_KEY) !== '0';
  } catch {
    return true;
  }
}

export function updateChromeVar() {
  const height = mobileQuery.matches ? chromeHeight() : 0;
  document.documentElement.style.setProperty('--chrome-h', `${height}px`);
}
