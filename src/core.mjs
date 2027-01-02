import { boardHash, colourFor, OFF_PISTE } from './board.mjs';
import { t } from './copy.mjs';
import { nearestWallPoint } from './geometry.mjs';
import { REGIONS } from './plan-data.mjs';
import { regionAt } from './regions.mjs';
/**
 * Shared low-level state, DOM references, plan helpers and aim preview used by
 * every UI module. Imports only pure modules, never feature modules.
 *
 * @typedef {import('./types.js').Pin} Pin
 * @typedef {import('./types.js').Colour} Colour
 */
export const world = /** @type {{ wallGrid: any }} */ ({ wallGrid: null });

/* ------------------------------------------------------------------ dom --- */

/**
 * @template {HTMLElement} [T=HTMLElement]
 * @param {string} id
 * @returns {T}
 */
export const $ = (id) => /** @type {T} */ (/** @type {unknown} */ (document.getElementById(id)));

/** @type {import('./types.js').Elements} */
export const els = {
  viewport: /** @type {HTMLDivElement} */ ($('viewport')),
  stage: $('stage'),
  markers: $('markers'),
  aim: $('aim'),
  aimRaw: $('aimRaw'),
  card: $('card'),
  cardHide: $('cardHide'),
  cardShow: $('cardShow'),
  cardDisc: $('spotDisc'),
  cardNames: /** @type {HTMLElement} */ (document.querySelector('.card__names')),
  cardTitle: $('spotTitle'),
  cardArea: $('spotArea'),
  descriptionBlock: /** @type {HTMLDivElement} */ ($('descriptionBlock')),
  cardNote: $('spotCaption'),
  personalNotesBlock: /** @type {HTMLDivElement} */ ($('personalNotesBlock')),
  personalNoteView: /** @type {HTMLDivElement} */ ($('personalNoteView')),
  personalNoteText: $('personalNoteText'),
  personalNoteToggle: $('personalNoteToggle'),
  personalNoteInput: $('personalNoteInput'),
  circuitFilter: $('circuitFilter'),
  problemTools: $('problemTools'),
  problemSort: /** @type {HTMLSelectElement} */ ($('problemSort')),
  hideDoneBtn: $('hideDoneBtn'),
  cardMenu: $('cardMenu'),
  cardMenuBtn: $('cardMenuBtn'),
  boardNote: $('boardNote'),
  boardName: $('boardName'),
  boardNameInput: $('boardNameInput'),
  boardCreated: $('boardCreated'),
  boardAdd: $('boardAdd'),
  boardHide: $('boardHide'),
  dropBtn: $('dropBtn'),
  addBtn: $('addBtn'),
  tidyBtn: $('tidyBtn'),
  editBtn: $('editBtn'),
  moveBtn: $('moveBtn'),
  deleteBtn: $('deleteBtn'),
  problemsBtn: $('problemsBtn'),
  cardDetails: $('cardDetails'),
  cardList: $('cardList'),
  pinPos: $('pinPos'),
  prevPin: $('prevPin'),
  nextPin: $('nextPin'),
  pinDoneBtn: $('pinDoneBtn'),
  labelsBtn: $('labelsBtn'),
  labelsText: $('labelsText'),
  pinSizeBtn: $('pinSizeBtn'),
  pinSizeText: $('pinSizeText'),
  snapBtn: $('snapBtn'),
  snapText: $('snapText'),
  undoBtn: $('undoBtn'),
  redoBtn: $('redoBtn'),
  savedBtn: $('savedBtn'),
  pickbar: $('pickbar'),
  pickText: $('pickText'),
  pickWall: $('pickWall'),
  pickCancel: $('pickCancel'),
  problemList: $('problemList'),
  problemProgress: $('problemProgress'),
  problemDoneCount: $('problemDoneCount'),
  clearDoneBtn: $('clearDoneBtn'),
  problemEmpty: $('problemEmpty'),
  collections: $('collections'),
  collectionsView: $('collectionsView'),
  aboutView: $('aboutView'),
  aboutBtn: $('aboutBtn'),
  aboutBackBtn: $('aboutBackBtn'),
  collectionList: $('collectionList'),
  collectionsEmpty: $('collectionsEmpty'),
  collectionsStatusText: $('collectionsStatusText'),
  collectionsUndo: $('collectionsUndo'),
  collectionsSaved: $('collectionsSaved'),
  collectionsUpdate: $('collectionsUpdate'),
  collectionsWarning: $('collectionsWarning'),
  collectionsWarningText: $('collectionsWarningText'),
  collectionsWarningActions: $('collectionsWarningActions'),
  warningExportBtn: $('warningExportBtn'),
  warningDeleteBtn: $('warningDeleteBtn'),
  newCollectionBtn: $('newCollectionBtn'),
  newCollectionForm: $('newCollectionForm'),
  newCollectionName: $('newCollectionName'),
  newCollectionCancel: $('newCollectionCancel'),
  duplicateBtn: $('duplicateBtn'),
  shareCard: $('shareCard'),
  shareCardTitle: $('shareCardTitle'),
  shareCardStatus: $('shareCardStatus'),
  shareCardHint: $('shareCardHint'),
  shareCircuits: $('shareCircuits'),
  shareCircuitChips: $('shareCircuitChips'),
  shareCircuitsAll: $('shareCircuitsAll'),
  sharePreviewImage: $('sharePreviewImage'),
  sharePreviewImg: /** @type {HTMLImageElement} */ ($('sharePreviewImg')),
  shareLinkPreview: $('shareLinkPreview'),
  shareLinkText: $('shareLinkText'),
  shareLinkQr: $('shareLinkQr'),
  shareFileSize: $('shareFileSize'),
  shareGoBtn: $('shareGoBtn'),
  shareCopyBtn: $('shareCopyBtn'),
  sharePrintBtn: $('sharePrintBtn'),
  printSheet: $('printSheet'),
  importBtn: $('importBtn'),
  exportAllBtn: $('exportAllBtn'),
  importFile: $('importFile'),
  composer: $('composer'),
  pinForm: $('pinForm'),
  composerDraftNote: $('composerDraftNote'),
  composerTitle: $('composerTitle'),
  composerWhere: $('composerWhere'),
  colours: $('colours'),
  colourChip: $('colourChip'),
  colourChipDisc: $('colourChipDisc'),
  colourChipText: $('colourChipText'),
  colourPicker: $('colourPicker'),
  colourHint: $('colourHint'),
  numberChip: $('numberChip'),
  caption: $('caption'),
  number: $('number'),
  discardDraftBtn: $('discardDraftBtn'),
  savePin: $('savePin'),
  nextPinBtn: $('nextPinBtn'),
  toastStack: $('toastStack'),
  toast: $('toast'),
  toastText: $('toastText'),
  toastAction: $('toastAction'),
  liveStatus: $('liveStatus'),
};

export const mobileQuery = window.matchMedia('(max-width: 920px)');

/* Reduced motion cuts the map's travel and the marker settle wait, not just
   the CSS transitions. */
export const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

/** @type {import('./types.js').AppState} */
export const state = {
  pins: [], // [{ x, y, colour, number, caption, personalNote?, done? }]
  selected: null, // index into pins
  pulsedPin: null,
  collectionId: null, // the saved collection this tab is editing
  pendingCollectionName: '', // name to use if a full list stopped a link being saved
  detached: null, // { id, print } for a collection another tab deleted
  draft: null, // { x, y, colour, picked } while the composer is open
  composing: false, // the annotation panel is showing the composer
  picking: false,
  addingNext: false, // a Next Pin loop is active, so the pickbar exits with Done
  zoom: 1,
  tx: 0,
  ty: 0,
  baseW: 0,
  baseH: 0,
  labels: true,
  details: true,
  snap: true,
  cardView: 'details',
  pinMode: 'pin',
  moving: false,
  editingIndex: null,
  circuitFilter: null,
  problemSort: 'plan',
  hideDone: false,
};

/**
 * Stable key for grouping/filtering pins by circuit; off-piste is its own key.
 * @param {string|null} colour
 * @returns {string}
 */
export const circuitKey = (colour) => colour || 'off-piste';

/**
 * @param {number} v
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

const SMALL_WORDS = new Set(['of', 'the', 'and', 'a', 'an', 'in', 'on']);

/**
 * @param {string} s
 * @returns {string}
 */
export const cap = (s) =>
  s
    .split(' ')
    .map((word, index) => (index > 0 && SMALL_WORDS.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ');

/* --------------------------------------------------------------- helpers --- */

/**
 * CSS paint for a circuit's swatch, split across the two colours when it has
 * more than one.
 * @param {string[]} colours
 * @returns {string}
 */
export function colourBackground(colours) {
  return colours.length > 1 ? `linear-gradient(135deg, ${colours[0]} 0 49%, ${colours[1]} 49% 100%)` : colours[0];
}

/**
 * @param {Colour|null} colour
 * @returns {{ bg: string, ink: string, label: string }}
 */
export function lookFor(colour) {
  if (!colour) return { bg: 'var(--ink-soft)', ink: 'var(--surface)', label: OFF_PISTE };
  return {
    bg: colourBackground(colour.colours),
    ink: colour.ink,
    label: colour.label,
  };
}

/**
 * Display look for a pin's circuit.
 * @param {{ colour: string|null }} pin
 * @returns {{ bg: string, ink: string, label: string }}
 */
export function pinLook(pin) {
  return lookFor(colourFor(pin.colour));
}

/**
 * Display name for a pin: its circuit and, when numbered, its number.
 * @param {{ label: string }} look
 * @param {string} number
 * @returns {string}
 */
export function pinTitle(look, number) {
  return number ? t('card.pinTitle', { circuit: look.label, number }) : look.label;
}

/**
 * Count pins per circuit in first-seen order, with the display details needed
 * by the circuit filter chips and the share-card circuit picker.
 * @param {Pin[]} pins
 * @returns {Map<string, { key: string, label: string, bg: string, count: number }>}
 */
export function circuitGroups(pins) {
  /** @type {Map<string, { key: string, label: string, bg: string, count: number }>} */
  const groups = new Map();
  for (const pin of pins) {
    const key = circuitKey(pin.colour);
    const existing = groups.get(key);
    if (existing) existing.count += 1;
    else {
      const look = pinLook(pin);
      groups.set(key, { key, label: look.label, bg: look.bg, count: 1 });
    }
  }
  return groups;
}

function clearMoveEditState() {
  state.moving = false;
  state.editingIndex = null;
}

/** Clear transient composer/pick edit state before another board operation. */
export function clearEditingState() {
  state.draft = null;
  clearMoveEditState();
}

/** End picking mode without touching the composer's own state. */
export function clearPickingState() {
  state.picking = false;
  state.addingNext = false;
  clearMoveEditState();
}

/** Prepare the visible board state after loading or importing a collection. */
export function resetLoadedBoardState() {
  clearEditingState();
  state.addingNext = false;
  state.details = true;
  state.cardView = 'details';
  state.pendingCollectionName = '';
  state.detached = null;
  state.circuitFilter = null;
  state.problemSort = 'plan';
  state.hideDone = false;
}

/**
 * Name of the plan region containing a normalised point (climbing areas only).
 * @param {number} x
 * @param {number} y
 * @returns {string}
 */
export function areaNameAt(x, y) {
  return regionAt(REGIONS, x, y)?.name || '';
}

/**
 * Display name of the plan region containing a normalised point.
 * @param {number} x
 * @param {number} y
 * @returns {string}
 */
export function areaLabelAt(x, y) {
  return cap(areaNameAt(x, y));
}

/* -------------------------------------------------------------- hash i/o --- */

export function baseUrl() {
  return location.href.split('#')[0];
}

/** @param {Pin[]} pins */
export function writeHash(pins) {
  if (!pins.length) {
    clearHash();
    return;
  }
  const hash = boardHash(pins, state.selected);
  if (location.hash === hash) return;
  try {
    history.replaceState(null, '', hash);
  } catch {
    location.hash = hash.slice(1);
  }
}

function clearHash() {
  if (!location.hash) return;
  try {
    history.replaceState(null, '', baseUrl());
  } catch {
    location.hash = '';
  }
}

/* -------------------------------------------------------------- gestures --- */

export const pointers = new Map();

export const cursorState = {
  /* A pointer with a cursor (a mouse, a pen) knows where it is before it presses,
     so picking can preview straight away. A finger does not, so it waits for
     the press. Decided by input capability rather than screen width, because a
     tablet with a mouse should still get the hover preview. */
  coarse: window.matchMedia('(hover: none), (pointer: coarse)'),
  /* Where the cursor was last seen over the viewport, in client coords, so
     picking can preview at once on a device that has a cursor. */
  last: /** @type {{ x: number, y: number } | null} */ (null),
  /* True once a real mouse or pen event has been seen. A media query alone is
     not reliable — headless and remote browsers report a coarse pointer while
     still delivering mouse moves — so the preview trusts the events. */
  sawMouse: false,
};

/**
 * @param {number} clientX
 * @param {number} clientY
 * @returns {{ x: number, y: number } | null}
 */
export function normalisedAt(clientX, clientY) {
  const rect = els.stage.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const x = (clientX - rect.left) / rect.width;
  const y = (clientY - rect.top) / rect.height;
  if (x < 0 || x > 1 || y < 0 || y > 1) return null;
  return { x, y };
}

/* A tap lands inside a pin's touch box or on the ink between walls; when
   snapping is on, nudge the point onto the nearest wall line so the pin
   records the wall the climber meant, not a pixel beside it. Off, or when no
   wall is within reach, the tap is used as it landed. */
/**
 * @param {{ x: number, y: number }} point
 * @returns {{ x: number, y: number, snapped: boolean, wall?: string }}
 */
export function snappedPoint(point) {
  if (!state.snap) return { ...point, snapped: false };
  const wall = nearestWallPoint(point.x, point.y, world.wallGrid);
  return wall ? { ...wall, snapped: true, wall: areaNameAt(wall.x, wall.y) } : { ...point, snapped: false };
}

/* While picking, a held pointer keeps previewing its landing spot until it
   travels further than DRAG_SLOP, at which point it is clearly panning and
   the preview steps aside. */
export const DRAG_SLOP = 24;

/* How long two-click confirmations (Delete, Clear done) stay armed. */
export const CONFIRM_TIMEOUT_MS = 4000;

/** @type {{ visible: boolean }} */
export const aimState = { visible: false };

/* While a finger or mouse is held down over the plan, show where the pin will
   land — the snapped point as a solid dot, and, when snapping actually moved
   it, the spot pressed as a faint ring joined to the dot. It is positioned
   directly rather than through renderMarkers(), so a drag costs one style
   write per move instead of rebuilding every marker. */
/** @param {{ x: number, y: number }} point */
export function showAim(point) {
  const spot = snappedPoint(point);
  aimState.visible = true;
  els.aim.hidden = false;
  els.aim.style.left = `${spot.x * 100}%`;
  els.aim.style.top = `${spot.y * 100}%`;
  els.aim.classList.toggle('is-snapped', spot.snapped);
  els.aimRaw.hidden = !spot.snapped;
  const wallLabel = spot.wall ? t('pick.aiming', { area: cap(spot.wall) }) : '';
  els.pickWall.textContent = wallLabel;
  els.pickWall.hidden = !wallLabel;
  if (spot.snapped) {
    /* Screen-space offset back to the pressed spot, un-scaled by the zoom so
       the leader is a constant thickness however far the plan is zoomed. */
    const k = state.zoom || 1;
    const rawX = ((point.x - spot.x) * els.stage.clientWidth) / k;
    const rawY = ((point.y - spot.y) * els.stage.clientHeight) / k;
    const len = Math.hypot(rawX, rawY);
    const angle = (Math.atan2(rawY, rawX) * 180) / Math.PI;
    els.aim.style.setProperty('--aim-lead-len', `${len}px`);
    els.aim.style.setProperty('--aim-lead-angle', `${angle}deg`);
    els.aim.style.setProperty('--aim-raw-x', `${rawX}px`);
    els.aim.style.setProperty('--aim-raw-y', `${rawY}px`);
  }
}

export function hideAim() {
  aimState.visible = false;
  els.pickWall.hidden = true;
  els.pickWall.textContent = '';
  if (els.aim.hidden) return;
  els.aim.hidden = true;
  els.aim.classList.remove('is-snapped');
}
