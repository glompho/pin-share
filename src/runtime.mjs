import { cleanPersonalNote, problemOrder } from './board.mjs';
import { t } from './copy.mjs';
import {
  areaLabelAt,
  CONFIRM_TIMEOUT_MS,
  circuitGroups,
  circuitKey,
  clamp,
  els,
  mobileQuery,
  pinLook,
  pinTitle,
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
  saveCurrentCollection,
} from './persistence.mjs';
import { MAP } from './plan-data.mjs';

/**
 * View/camera, render orchestration, selection, settings and card/delete
 * actions. Feature callbacks (markers, history) are installed by app.js so this
 * module never imports feature modules.
 *
 * @typedef {import('./types.js').Pin} Pin
 * @typedef {'pin'|'dot'|'tiny'} PinMode
 */

/**
 * @typedef {{
 *   renderMarkers?: () => void,
 *   scheduleBubbles?: (delay?: number) => void,
 *   placeBubbles?: () => void,
 *   resetBubbleStyles?: () => void,
 *   commit?: (label: string) => void,
 *   undo?: () => void,
 *   flushRemote?: () => void,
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

/* A zoom this close to fit still counts as un-zoomed. */
export const ZOOM_FIT_EPSILON = 1.001;

const LABELS_KEY = 'pinboard.labels.v1';

const SNAP_KEY = 'pinboard.snap.v1';

const CARD_KEY = 'pinboard.card.v1';

/**
 * @param {string} key
 * @returns {string | null}
 */
function readSetting(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * @param {string} key
 * @param {string} value
 */
function writeSetting(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage may be unavailable */
  }
}

/* ------------------------------------------------------------------ view --- */

function chromeHeight() {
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

function screenCentre() {
  const i = insets();
  return {
    x: i.left + Math.max(0, i.vw - i.left - i.right) / 2,
    y: i.top + Math.max(0, i.vh - i.top - i.bottom) / 2,
  };
}

/** Normalised plan point under the visible centre, or null when it is off-plan. */
export function screenCentrePoint() {
  if (!state.baseW || !state.baseH) return null;
  const centre = screenCentre();
  const x = (centre.x - state.tx) / (state.baseW * state.zoom);
  const y = (centre.y - state.ty) / (state.baseH * state.zoom);
  return x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { x, y } : null;
}

export function apply() {
  els.stage.style.transform = `translate(${state.tx}px, ${state.ty}px) scale(${state.zoom})`;
  els.stage.style.setProperty('--pin-scale', String(1 / state.zoom));
  /* While the plan sits at fit, zooming is a no-op beyond fit — so the
     zoom controls stay out of the way until the view is actually zoomed in. */
  document.body.classList.toggle('is-zoomed', state.zoom > ZOOM_FIT_EPSILON);
  if (!els.stage.classList.contains('is-animating')) hooks.scheduleBubbles?.(120);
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

let animTimer = 0;

function animateTransform() {
  clearTimeout(animTimer);
  if (reduceMotion.matches) {
    els.stage.classList.remove('is-animating');
    apply();
    hooks.scheduleBubbles?.();
    return;
  }
  els.stage.classList.add('is-animating');
  apply();
  animTimer = setTimeout(() => {
    els.stage.classList.remove('is-animating');
    hooks.scheduleBubbles?.();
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
 * Change the zoom while keeping the view point (px, py) fixed.
 * @param {number} px
 * @param {number} py
 * @param {number} next
 */
export function scaleAround(px, py, next) {
  const k = next / state.zoom;
  state.tx = px - (px - state.tx) * k;
  state.ty = py - (py - state.ty) * k;
  state.zoom = next;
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
  if (state.zoom <= ZOOM_FIT_EPSILON && next > state.zoom) nudgeZoomControls();
  scaleAround(px, py, next);
  clampPan();
  apply();
}

/* ------------------------------------------------------------ zoom reveal --- */

/* The zoom controls are hidden while the plan sits at fit. A pinch, wheel or
   key that starts to zoom from there peeks them in for a moment, after which
   the zoomed-in state itself keeps them on screen. */
let zoomPeekTimer = 0;

function scheduleZoomPeekEnd() {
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
  scaleAround(px, py, next);
  clampPan();
  animateTransform();
}

/* Which of the three annotation panels owns the margin note. One is shown at
   a time: the pin card, the collection note, or picking/composing; the Details
   button brings back whichever card state.details collapsed. */
function panelStates() {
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
  if (personalNoteEditingIndex !== null && personalNoteEditingIndex !== state.selected) {
    endPersonalNoteEdit({ renderAfter: false, notifyRemote: false });
  }
  if (state.circuitFilter && !state.pins.some((pin) => circuitKey(pin.colour) === state.circuitFilter)) {
    state.circuitFilter = null;
  }
  /* Any redraw changes what the menu was opened over: close it first. */
  if (!els.cardMenu.hidden) closeCardMenu();
  resetClearDone();
  hooks.renderMarkers?.();
  renderCard();
  const { hasPins, hasSelection, busy, card, cardShow, boardNote } = panelStates();
  els.card.hidden = !card;
  els.cardShow.hidden = !cardShow;
  els.boardNote.hidden = !boardNote;
  const showCollection = !hasSelection;
  const showLabel = t(showCollection ? 'tool.showCollectionDetails' : 'tool.showPinDetails');
  els.cardShow.setAttribute('aria-label', showLabel);
  els.cardShow.title = showLabel;
  els.cardShow.setAttribute('aria-controls', showCollection ? 'boardNote' : 'card');
  renderBoardNote();
  /* The chevron puts the whole card away; the icon brings it back whole. */
  els.cardHide.setAttribute('aria-label', t('tool.hidePinDetails'));
  els.cardHide.title = t('tool.hidePinDetails');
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
    const doneLabel = t(done ? 'card.markPinNotDone' : 'card.markPinDone');
    els.pinDoneBtn.setAttribute('aria-label', doneLabel);
    els.pinDoneBtn.title = doneLabel;
  }
  els.problemsBtn.setAttribute('aria-pressed', String(listing));
  els.problemsBtn.setAttribute('aria-label', t('card.allProblemsCount', { count: state.pins.length }));
  els.problemsBtn.title = t(listing ? 'card.backToPinDetails' : 'card.allProblems');
  /* Move and Delete act on a spot: they drop out while picking or editing. */
  const menuAllowed = hasSelection && state.details && !listing && !busy;
  els.cardMenuBtn.hidden = !menuAllowed;
  els.editBtn.hidden = listing;
  els.moveBtn.hidden = listing;
  els.deleteBtn.hidden = listing;
  document.body.classList.toggle('is-picking', state.picking);
  els.pickbar.hidden = !state.picking || state.composing;
  els.pickCancel.textContent = t(state.addingNext ? 'common.done' : 'common.cancel');

  if (listing) {
    renderProblemProgress();
    renderCircuitFilter();
    renderProblems();
  }
  els.markers.classList.toggle('markers--dense', state.pins.length > 8);

  renderDocumentTitle(hasSelection);
  updateChromeVar();
}

/** @param {boolean} hasSelection */
function renderDocumentTitle(hasSelection) {
  const boardName = boardTitle();
  const pinTotal = state.pins.length;
  if (!currentCollection() && pinTotal === 0) {
    document.title = t('meta.title');
  } else if (pinTotal === 1 && hasSelection) {
    const pin = state.pins[/** @type {number} */ (state.selected)];
    const area = areaLabelAt(pin.x, pin.y);
    document.title = t('doc.titlePin', { board: boardName, detail: pin.caption || area });
  } else if (pinTotal > 0) {
    document.title =
      pinTotal === 1
        ? t('doc.titleCountOne', { board: boardName })
        : t('doc.titleCountMany', { board: boardName, count: pinTotal });
  } else {
    document.title = t('doc.titleBoard', { board: boardName });
  }
}

/**
 * @param {HTMLElement} el
 * @param {string} name
 */
function replayClass(el, name) {
  el.classList.remove(name);
  void el.offsetWidth;
  el.classList.add(name);
}

export function renderBoardNote() {
  const title = boardTitle();
  els.boardName.textContent = title;
  const rename = t('board.renameAria', { name: title });
  els.boardName.setAttribute('aria-label', rename);
  els.boardName.title = rename;
  const current = currentCollection();
  let meta = '';
  if (current) {
    const date = formatCreatedDate(current.createdAt);
    const count = current.pins.length;
    meta = !count
      ? t('board.metaEmpty', { date })
      : count === 1
        ? t('board.metaPin', { date })
        : t('board.metaPins', { date, count });
  }
  els.boardCreated.textContent = meta;
  els.boardCreated.title = current ? t('board.madeFull', { date: formatFullDate(current.createdAt) }) : '';
  els.boardCreated.hidden = !current;
}

const PERSONAL_NOTE_SAVE_DELAY = 350;

/** @type {number|null} */
let personalNoteEditingIndex = null;
let personalNoteStart = '';
let personalNoteTimer = 0;

/**
 * @param {number} index
 * @param {string} value
 * @returns {boolean}
 */
function applyPersonalNote(index, value) {
  const pin = state.pins[index];
  if (!pin) return false;
  const clean = cleanPersonalNote(value);
  if (clean === (pin.personalNote || '')) return false;
  if (clean) pin.personalNote = clean;
  else delete pin.personalNote;
  saveCurrentCollection();
  return true;
}

function resizePersonalNoteInput() {
  const input = els.personalNoteInput;
  input.style.height = 'auto';
  input.style.height = `${input.scrollHeight + 2}px`;
}

/**
 * @param {{ cancel?: boolean, renderAfter?: boolean, focusToggle?: boolean, notifyRemote?: boolean }} [options]
 * @returns {boolean}
 */
function endPersonalNoteEdit({ cancel = false, renderAfter = true, focusToggle = false, notifyRemote = true } = {}) {
  if (personalNoteEditingIndex === null) return false;
  const index = personalNoteEditingIndex;
  const value = cancel ? personalNoteStart : els.personalNoteInput.value;
  clearTimeout(personalNoteTimer);
  personalNoteTimer = 0;
  personalNoteEditingIndex = null;
  personalNoteStart = '';
  els.personalNoteInput.style.height = '';
  /* Finish any other-tab refresh first so this local note lands on the pins
     that are actually in the store, not on a stale snapshot. */
  if (notifyRemote) hooks.flushRemote?.();
  const changed = applyPersonalNote(index, value);
  if (renderAfter) {
    render();
    if (focusToggle) els.personalNoteToggle.focus({ preventScroll: true });
  }
  return changed;
}

export function beginPersonalNoteEdit() {
  if (state.selected === null || state.cardView !== 'details') return;
  const pin = state.pins[state.selected];
  if (!pin) return;
  if (personalNoteEditingIndex !== null) endPersonalNoteEdit({ renderAfter: false, notifyRemote: false });
  personalNoteEditingIndex = state.selected;
  personalNoteStart = pin.personalNote || '';
  els.personalNoteInput.value = personalNoteStart;
  render();
  els.personalNoteInput.focus({ preventScroll: true });
  const end = els.personalNoteInput.value.length;
  els.personalNoteInput.setSelectionRange(end, end);
}

export function personalNoteInputChanged() {
  if (personalNoteEditingIndex === null) return;
  resizePersonalNoteInput();
  clearTimeout(personalNoteTimer);
  personalNoteTimer = setTimeout(() => {
    personalNoteTimer = 0;
    if (personalNoteEditingIndex !== null) applyPersonalNote(personalNoteEditingIndex, els.personalNoteInput.value);
  }, PERSONAL_NOTE_SAVE_DELAY);
}

export function commitPersonalNoteEdit() {
  endPersonalNoteEdit({ cancel: false, renderAfter: true });
}

export function cancelPersonalNoteEdit() {
  if (personalNoteEditingIndex === null) return;
  endPersonalNoteEdit({ cancel: true, renderAfter: true, focusToggle: true });
}

/** Finish an in-progress note before another selection takes over. */
export function flushPersonalNoteEdit() {
  endPersonalNoteEdit({ cancel: false, renderAfter: false });
}

export function isPersonalNoteEditing() {
  return personalNoteEditingIndex !== null;
}

function renderCard() {
  if (state.selected === null) return;
  const pin = state.pins[state.selected];
  if (!pin) return;

  const look = pinLook(pin);
  const area = areaLabelAt(pin.x, pin.y);
  const list = state.cardView === 'list';
  const title = list ? boardTitle() : pinTitle(look, pin.number);
  const where = list
    ? state.pins.length === 1
      ? t('card.listAreaOne')
      : t('card.listAreaMany', { count: state.pins.length })
    : area;
  const caption = pin.caption || '';
  const personal = pin.personalNote || '';
  const editingPersonal = personalNoteEditingIndex === state.selected;
  const swapped = els.cardTitle.textContent !== title || els.cardArea.textContent !== where;
  const noted = els.cardNote.textContent !== caption;

  els.cardDisc.style.setProperty('--pin-bg', look.bg);
  els.cardTitle.textContent = title;
  els.cardArea.textContent = where;
  els.descriptionBlock.hidden = !caption;
  els.cardNote.textContent = caption;
  els.cardNote.hidden = !caption;
  if (editingPersonal) {
    els.personalNoteView.hidden = true;
    els.personalNoteInput.hidden = false;
    resizePersonalNoteInput();
  } else {
    els.personalNoteView.hidden = false;
    els.personalNoteInput.hidden = true;
    els.personalNoteText.textContent = personal;
    els.personalNoteText.hidden = !personal;
    els.personalNoteToggle.textContent = t(personal ? 'card.editPersonalNote' : 'card.addPersonalNote');
  }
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
  if (state.selected !== index) {
    flushPersonalNoteEdit();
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

let deleteArmed = false;

let deleteTimer = 0;

function resetDelete() {
  deleteArmed = false;
  clearTimeout(deleteTimer);
  els.deleteBtn.textContent = t('card.delete');
  els.deleteBtn.classList.remove('is-armed');
}

export function deleteSelected() {
  if (state.selected === null) return;
  if (personalNoteEditingIndex !== null) flushPersonalNoteEdit();
  if (!deleteArmed) {
    deleteArmed = true;
    els.deleteBtn.textContent = t('card.deleteArmed');
    els.deleteBtn.classList.add('is-armed');
    deleteTimer = setTimeout(resetDelete, CONFIRM_TIMEOUT_MS);
    return;
  }
  resetDelete();
  closeCardMenu();
  const index = state.selected;
  const removed = state.pins[index];
  if (!removed) return;
  hooks.commit?.(t('history.actionDelete', { title: pinTitle(pinLook(removed), removed.number) }));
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
  toast(t('card.deleteToast'), {
    label: t('common.undo'),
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
function setCircuitFilter(filter) {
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

function renderCircuitFilter() {
  const chips = circuitGroups(state.pins);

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
    button.setAttribute(
      'aria-label',
      key === null ? t('card.showAllPins', { count }) : t('card.showOnlyPins', { circuit: label, count }),
    );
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

  addChip(null, t('card.allChip'), '', state.pins.length);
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

let clearDoneArmed = false;

let clearDoneTimer = 0;

function resetClearDone() {
  clearDoneArmed = false;
  clearTimeout(clearDoneTimer);
  clearDoneTimer = 0;
  els.clearDoneBtn.textContent = t('card.clearDone');
  els.clearDoneBtn.classList.remove('is-armed');
}

/* Clear every done tick in the current collection. Ticks are outside undo
   history, so the first click arms the button and the second clears. */
export function clearDonePins() {
  if (!clearDoneArmed) {
    clearDoneArmed = true;
    els.clearDoneBtn.textContent = t('card.clearDoneArmed');
    els.clearDoneBtn.classList.add('is-armed');
    clearTimeout(clearDoneTimer);
    clearDoneTimer = setTimeout(resetClearDone, CONFIRM_TIMEOUT_MS);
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
  els.problemDoneCount.textContent = t('card.doneCount', { count: done });
  els.clearDoneBtn.hidden = done === 0;
}

const DONE_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.2 4.2L19 7"/></svg>';
const NOTE_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h14v16H5z"/><path d="M8 9h8M8 13h6"/></svg>';

/**
 * @param {{ pin: Pin, index: number, look: { bg: string }, area: string, titleText: string }} row
 * @returns {HTMLLIElement}
 */
function buildProblemRow({ pin, index, look, area, titleText }) {
  const item = document.createElement('li');
  item.className = `problem${index === state.selected ? ' is-selected' : ''}${pin.done ? ' is-done' : ''}`;
  const check = document.createElement('button');
  check.type = 'button';
  check.className = 'problem__check';
  check.setAttribute('role', 'checkbox');
  check.setAttribute('aria-checked', String(Boolean(pin.done)));
  check.setAttribute('aria-label', t(pin.done ? 'card.markNotDoneAria' : 'card.markDoneAria', { title: titleText }));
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
  const head = document.createElement('span');
  head.className = 'problem__head';
  const title = document.createElement('span');
  title.className = 'problem__title';
  title.textContent = titleText;
  head.append(title);
  if (pin.personalNote) {
    const mark = document.createElement('span');
    mark.className = 'problem__note-mark';
    mark.innerHTML = NOTE_SVG;
    const sr = document.createElement('span');
    sr.className = 'visually-hidden';
    sr.textContent = t('card.hasPersonalNote');
    head.append(mark, sr);
  }
  const areaEl = document.createElement('span');
  areaEl.className = 'problem__area';
  areaEl.textContent = area;
  body.append(head, areaEl);

  open.append(disc, body);
  open.addEventListener('click', () => selectPin(index, { focus: true }));
  item.append(check, open);
  return item;
}

function renderProblems() {
  const rows = problemOrder(state.pins, {
    circuit: state.circuitFilter,
    hideDone: state.hideDone,
    sort: state.problemSort,
  });
  const frag = document.createDocumentFragment();
  for (const { pin, index } of rows) {
    const look = pinLook(pin);
    const area = areaLabelAt(pin.x, pin.y);
    frag.append(buildProblemRow({ pin, index, look, area, titleText: pinTitle(look, pin.number) }));
  }
  els.problemList.replaceChildren(frag);
  els.problemEmpty.hidden = rows.length > 0;
  if (!rows.length) {
    const doneHidden =
      state.hideDone &&
      state.pins.some((pin) => pin.done && (!state.circuitFilter || circuitKey(pin.colour) === state.circuitFilter));
    els.problemEmpty.textContent = doneHidden
      ? t(state.circuitFilter ? 'card.noProblemsHiddenCircuit' : 'card.noProblemsHidden')
      : t('card.noProblems');
  }
}

function openProblems() {
  if (state.pins.length < 2) return;
  flushPersonalNoteEdit();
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
  if (!visible) flushPersonalNoteEdit();
  state.details = Boolean(visible);
  if (state.details) state.cardView = 'details';
  saveDetails();
  render();
  // At fit, let the plan reclaim the space; when zoomed in, leave the view alone.
  if (state.zoom < ZOOM_FIT_EPSILON) relayout();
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
  const label = t(state.labels ? 'tool.placesHide' : 'tool.placesShow');
  els.labelsBtn.setAttribute('aria-pressed', String(state.labels));
  els.labelsBtn.setAttribute('aria-label', label);
  els.labelsBtn.title = label;
  els.labelsText.textContent = label;
  writeSetting(LABELS_KEY, state.labels ? '1' : '0');
}

/* The picking prompt says what the tap does, not how snapping works; the
   composer names the wall when a spot settles on one. startPicking() can
   override it for a caller with a reason. */
/** @param {boolean} moving */
export function pickMessage(moving) {
  return t(moving ? 'pick.promptMove' : 'pick.promptNew');
}

/* Snapping pulls a picked spot onto the nearest wall. It is on by default —
   the plan is all walls, and most spots belong on one — but a pin can also
   mark open floor, so it turns off and the choice is remembered. */
/** @param {boolean} on */
export function setSnap(on) {
  state.snap = Boolean(on);
  const label = t(state.snap ? 'pick.snapOn' : 'pick.snapOff');
  els.snapBtn.setAttribute('aria-pressed', String(state.snap));
  els.snapBtn.setAttribute('aria-label', label);
  els.snapBtn.title = label;
  els.snapText.textContent = t(state.snap ? 'pick.snapOnShort' : 'pick.snapOffShort');
  writeSetting(SNAP_KEY, state.snap ? '1' : '0');
}

/* Whether the user left the card open survives a reload: someone who works on
   a clean map should not have to put it away again on every visit. */
export function loadDetails() {
  return readSetting(CARD_KEY) !== '0';
}

function saveDetails() {
  writeSetting(CARD_KEY, state.details ? '1' : '0');
}

export function loadSnap() {
  return readSetting(SNAP_KEY) !== '0';
}

/* Pin display: full pins, dots, or tiny numbered dots — one button cycles
   through them, naming the mode it is on. */
const MODE_KEY = 'pinboard.pins.v1';

/** @type {PinMode[]} */
const PIN_MODES = ['pin', 'dot', 'tiny'];

const PIN_MODE_ICONS = {
  pin: '<path d="M12 21s7-6.4 7-11a7 7 0 1 0-14 0c0 4.6 7 11 7 11Z"/><circle cx="12" cy="10" r="2.4"/>',
  dot: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
  tiny: '<circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none"/>',
};

const PIN_MODE_KEYS = { pin: 'tool.pinSize.pin', dot: 'tool.pinSize.dot', tiny: 'tool.pinSize.tiny' };

export function loadPinMode() {
  const mode = readSetting(MODE_KEY);
  return mode === 'dot' || mode === 'tiny' ? mode : 'pin';
}

/* Tidy only makes sense while markers show their full arrows; it sits first in
   the rail so showing or hiding it grows away from the anchored tools. */
function syncTidy() {
  els.tidyBtn.hidden = state.pins.length < 2 || state.pinMode !== 'pin';
}

export function applyPinMode() {
  els.markers.classList.toggle('markers--dots', state.pinMode === 'dot');
  els.markers.classList.toggle('markers--tiny', state.pinMode === 'tiny');
  syncTidy();
  const modeLabel = t(PIN_MODE_KEYS[state.pinMode]);
  const label = t('tool.pinSize.aria', { mode: modeLabel });
  els.pinSizeBtn.setAttribute('aria-label', label);
  els.pinSizeBtn.title = label;
  els.pinSizeBtn.dataset.mode = state.pinMode;
  els.pinSizeText.textContent = modeLabel;
  const icon = els.pinSizeBtn.querySelector('svg');
  if (icon) icon.innerHTML = PIN_MODE_ICONS[state.pinMode];
}

/** @param {PinMode} mode */
export function setPinMode(mode) {
  if (!PIN_MODES.includes(mode) || mode === state.pinMode) return;
  state.pinMode = mode;
  applyPinMode();
  if (mode === 'pin') hooks.placeBubbles?.();
  else hooks.resetBubbleStyles?.();
  writeSetting(MODE_KEY, mode);
}

export function cyclePinMode() {
  const next = PIN_MODES[(PIN_MODES.indexOf(state.pinMode) + 1) % PIN_MODES.length];
  setPinMode(next);
}

export function loadLabels() {
  return readSetting(LABELS_KEY) !== '0';
}

export function updateChromeVar() {
  const height = mobileQuery.matches ? chromeHeight() : 0;
  document.documentElement.style.setProperty('--chrome-h', `${height}px`);
}
