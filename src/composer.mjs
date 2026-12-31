import {
  COLOURS,
  cleanNumber,
  colourFor,
  detectColour,
  detectNumber,
  MAX_NOTE,
  MAX_PINS,
  OFF_PISTE,
  suggestedPinNumber,
} from './board.mjs';
import { flushRemoteChange, remoteCopyContext, saveBoardEdit } from './collections-ui.mjs';
import {
  areaNameAt,
  cap,
  clearEditingState,
  clearPickingState,
  cursorState,
  els,
  hideAim,
  lookFor,
  normalisedAt,
  pointers,
  showAim,
  state,
} from './core.mjs';
import { focusWhenVisible, rememberDialogOpener, restoreDialogFocus } from './dialog-focus.mjs';
import { announce, toast } from './feedback.mjs';
import { commit } from './history.mjs';
import { renderMarkers } from './markers.mjs';
import { centreOn, closeCardMenu, pickMessage, relayout, render, screenCentre } from './runtime.mjs';

/**
 * The composer, picking mode and the pin actions that use them.
 *
 * @typedef {import('./types.js').Pin} Pin
 * @typedef {{ caption: string, colour: string|null, number: string }} DraftBaseline
 * @typedef {{
 *   x: number,
 *   y: number,
 *   snapped: boolean,
 *   caption: string,
 *   colour: string|null,
 *   colourBase: string|null,
 *   colourPicked: boolean,
 *   colourDetected: boolean,
 *   number: string,
 *   numberBase: string,
 *   numberPicked: boolean,
 *   numberDetected: boolean,
 *   initial: DraftBaseline,
 * }} SavedDraft
 * @typedef {{ key: string, initial: DraftBaseline, snapped: boolean }} ActiveDraft
 */

/** @type {Map<string, SavedDraft>} */
const savedDrafts = new Map();
/** @type {ActiveDraft | null} */
let activeDraft = null;
/** @type {HTMLElement | null} */
let pickingOpener = null;
/** @type {HTMLElement | null} */
let pickingFallback = null;
/* Next Pin closes the composer without ending picking mode. */
let resumePickingOnClose = false;

function composerOpenerFallback() {
  if (!els.card.hidden && !els.cardMenuBtn.hidden) return els.cardMenuBtn;
  if (!els.addBtn.hidden) return els.addBtn;
  if (!els.dropBtn.hidden) return els.dropBtn;
  if (!els.boardAdd.hidden) return els.boardAdd;
  return els.viewport;
}

/** @param {boolean} moving */
function pickingFallbackTarget(moving) {
  if (moving) {
    if (!els.cardMenuBtn.hidden) return els.cardMenuBtn;
    if (!els.cardShow.hidden) return els.cardShow;
  }
  if (!els.addBtn.hidden) return els.addBtn;
  if (!els.dropBtn.hidden) return els.dropBtn;
  if (!els.boardAdd.hidden) return els.boardAdd;
  return els.viewport;
}

/* --------------------------------------------------------------- composer --- */

export function populateColours() {
  const frag = document.createDocumentFragment();
  const entries = [{ id: null, label: OFF_PISTE, colours: null }, ...COLOURS];

  for (const colour of entries) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `colour${colour.id ? '' : ' colour--none'}`;
    button.dataset.colour = colour.id || '';
    button.setAttribute('role', 'radio');
    button.setAttribute('aria-checked', 'false');
    button.setAttribute('aria-label', colour.id ? colour.label : `${OFF_PISTE} (no circuit colour)`);

    const disc = document.createElement('span');
    disc.className = 'colour__disc';
    if (colour.colours) {
      disc.style.setProperty(
        '--swatch-bg',
        colour.colours.length > 1
          ? `linear-gradient(135deg, ${colour.colours[0]} 0 49%, ${colour.colours[1]} 49% 100%)`
          : colour.colours[0],
      );
    }

    const label = document.createElement('span');
    label.className = 'colour__label';
    label.textContent = colour.id ? colour.label : OFF_PISTE;

    button.append(disc, label);
    button.tabIndex = -1;
    button.addEventListener('click', () => selectColour(colour.id));
    button.addEventListener('keydown', (event) => {
      if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      const buttons = [...els.colours.querySelectorAll('.colour')];
      const current = buttons.indexOf(button);
      let next = current;
      if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = buttons.length - 1;
      else {
        const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
        next = (current + step + buttons.length) % buttons.length;
      }
      event.preventDefault();
      const target = buttons[next];
      if (!(target instanceof HTMLElement)) return;
      target.focus({ preventScroll: true });
      selectColour(target.dataset.colour || null, { picked: true, close: false });
    });
    frag.append(button);
  }

  els.colours.append(frag);
}

/* Circuit opens a palette; number is an input right inside its chip, so it
   never adds a second field box under the note. */
/** @param {{ focus?: HTMLElement | null }} [options] */
export function closeColourPicker({ focus = null } = {}) {
  els.colourPicker.hidden = true;
  els.colourChip.setAttribute('aria-expanded', 'false');
  if (focus) focus.focus({ preventScroll: true });
}

export function toggleColourPicker() {
  if (!state.draft) return;
  const opening = els.colourPicker.hidden;
  closeColourPicker();
  if (!opening) return;
  els.colourPicker.hidden = false;
  els.colourChip.setAttribute('aria-expanded', 'true');
}

/**
 * @param {string | null} id
 * @param {{ picked?: boolean, close?: boolean }} [options]
 */
export function selectColour(id, { picked = true, close = true } = {}) {
  if (!state.draft) return;
  state.draft.colour = id;
  if (picked) {
    state.draft.colourPicked = true;
    state.draft.colourDetected = false;
  }
  if (!state.draft.numberPicked && !state.draft.numberDetected) {
    const suggested = suggestedPinNumber(state.pins, state.draft.colour);
    state.draft.number = suggested;
    state.draft.numberBase = suggested;
    els.number.value = suggested;
    updateNumberField();
  }
  syncColours();
  syncComposerDraft();
  if (picked && close) closeColourPicker({ focus: els.colourChip });
}

/**
 * @param {string} value
 * @param {{ picked?: boolean }} [options]
 */
export function setNumber(value, { picked = true } = {}) {
  if (!state.draft) return;
  state.draft.number = cleanNumber(value);
  if (picked) {
    state.draft.numberPicked = true;
    state.draft.numberDetected = false;
  }
  els.number.value = state.draft.number;
  updateNumberField();
  syncComposerDraft();
  renderMarkers();
}

export function updateNumberField() {
  const guessed = Boolean(state.draft && !state.draft.numberPicked && state.draft.numberDetected && state.draft.number);
  els.numberChip.classList.toggle('is-detected', guessed);
  const number = state.draft?.number ? state.draft.number : '';
  els.number.setAttribute('aria-label', `Number: ${number || 'none'}${guessed ? ', picked up from your note' : ''}`);
}

export function syncColours() {
  const selected = state.draft ? state.draft.colour : null;
  for (const raw of els.colours.querySelectorAll('.colour')) {
    const button = /** @type {HTMLButtonElement} */ (raw);
    const on = button.dataset.colour === (selected || '');
    button.classList.toggle('is-selected', on);
    button.setAttribute('aria-checked', String(on));
    button.tabIndex = on ? 0 : -1;
  }

  const found = state.draft && selected ? colourFor(selected) : null;
  const guessed = Boolean(state.draft && !state.draft.colourPicked && state.draft.colourDetected && selected);
  const look = lookFor(found);
  els.colourChipDisc.style.setProperty(
    '--chip-bg',
    selected ? look.bg : 'repeating-linear-gradient(135deg, var(--hatch-a) 0 3px, var(--hatch-b) 3px 6px)',
  );
  els.colourChipText.textContent = selected ? look.label : OFF_PISTE;
  els.colourChip.classList.toggle('is-detected', guessed);
  els.colourChip.setAttribute(
    'aria-label',
    `Circuit colour: ${selected ? look.label : OFF_PISTE}${guessed ? ', picked up from your note' : ''}`,
  );
  els.colourHint.hidden = !guessed;
  els.colourHint.textContent = guessed ? `Picked up ${look.label} from your note.` : '';
  renderMarkers();
}

/**
 * Draft key for the target being edited. New-pin drafts follow the page
 * session; edit drafts stay with the collection, pin index and original pin
 * fields so they only come back for the same pin.
 *
 * @param {Pin | null} source
 * @returns {string}
 */
function draftKeyFor(source) {
  if (!source) return 'new';
  const signature = JSON.stringify([source.colour ?? null, source.number, source.caption]);
  return `edit:${state.collectionId ?? 'unsaved'}:${state.editingIndex ?? 'x'}:${signature}`;
}

/**
 * @param {DraftBaseline} [initial]
 * @returns {boolean}
 */
function draftIsDirty(initial = activeDraft?.initial) {
  if (!state.draft || !initial) return false;
  return (
    els.caption.value.trim() !== initial.caption.trim() ||
    state.draft.colour !== initial.colour ||
    state.draft.number !== initial.number
  );
}

/**
 * @param {ActiveDraft} context
 * @returns {SavedDraft | null}
 */
function captureDraft(context) {
  const draft = state.draft;
  if (!draft) return null;
  return {
    x: draft.x,
    y: draft.y,
    snapped: context.snapped,
    caption: els.caption.value,
    colour: draft.colour,
    colourBase: draft.colourBase,
    colourPicked: draft.colourPicked,
    colourDetected: draft.colourDetected,
    number: draft.number,
    numberBase: draft.numberBase,
    numberPicked: draft.numberPicked,
    numberDetected: draft.numberDetected,
    initial: { ...context.initial },
  };
}

/** Show or hide the explicit Discard draft action for the open composer. */
export function syncComposerDraft() {
  els.discardDraftBtn.hidden = !draftIsDirty();
}

/**
 * Decide whether the closing composer leaves a session draft behind.
 * Returns the draft key when one was kept, so the caller can toast it.
 *
 * @returns {string | null}
 */
function keepDraftBeforeClose() {
  const context = activeDraft;
  if (!context) return null;
  const dirty = Boolean(state.draft && draftIsDirty());
  const saved = dirty ? captureDraft(context) : null;
  activeDraft = null;
  if (saved) {
    savedDrafts.set(context.key, saved);
    return context.key;
  }
  savedDrafts.delete(context.key);
  return null;
}

/**
 * @param {string} key
 * @returns {void}
 */
function showDraftKeptToast(key) {
  toast('Draft kept - reopen to finish it', {
    label: 'Discard',
    run: () => discardStoredDraft(key),
  });
}

/**
 * @param {string} key
 * @returns {void}
 */
function discardStoredDraft(key) {
  savedDrafts.delete(key);
  if (activeDraft?.key === key && els.composer.open) {
    activeDraft = null;
    closeComposer();
  }
}

/** Explicitly discard the current unfinished pin and close the composer. */
export function discardComposerDraft() {
  if (!activeDraft) return;
  const key = activeDraft.key;
  activeDraft = null;
  savedDrafts.delete(key);
  closeComposer();
}

/**
 * @param {number} x
 * @param {number} y
 * @param {Pin | null} source
 * @param {boolean} [snapped]
 */
export function openComposer(x, y, source, snapped = false) {
  closeCardMenu();
  closeColourPicker();
  const last = state.pins[state.pins.length - 1];
  const colourBase = source ? source.colour : last ? last.colour : null;
  const numberBase = source ? source.number : suggestedPinNumber(state.pins, colourBase);
  const freshCaption = source ? source.caption : '';

  state.draft = {
    x,
    y,
    colour: colourBase,
    colourBase,
    colourPicked: Boolean(source?.colour),
    colourDetected: false,
    number: numberBase,
    numberBase,
    numberPicked: Boolean(source?.number),
    numberDetected: false,
  };

  if (!state.draft.colourPicked) {
    const found = detectColour(freshCaption);
    state.draft.colour = found || colourBase;
    state.draft.colourDetected = Boolean(found);
  }
  if (!state.draft.numberPicked) {
    const found = detectNumber(freshCaption);
    const suggested = source ? numberBase : suggestedPinNumber(state.pins, state.draft.colour);
    state.draft.number = found || suggested;
    state.draft.numberBase = suggested;
    state.draft.numberDetected = Boolean(found);
  }

  const baseline = { caption: freshCaption, colour: state.draft.colour, number: state.draft.number };
  const key = draftKeyFor(source);
  const saved = savedDrafts.get(key) || null;
  let activeSnapped = snapped;
  if (saved) {
    activeSnapped = source ? snapped : saved.snapped;
    state.draft = {
      ...state.draft,
      x: source ? x : saved.x,
      y: source ? y : saved.y,
      colour: saved.colour,
      colourBase: saved.colourBase,
      colourPicked: saved.colourPicked,
      colourDetected: saved.colourDetected,
      number: saved.number,
      numberBase: saved.numberBase,
      numberPicked: saved.numberPicked,
      numberDetected: saved.numberDetected,
    };
  }

  const area = cap(areaNameAt(state.draft.x, state.draft.y));
  els.composerEyebrow.textContent = `${source ? 'Your pin' : 'New pin'}${saved ? ' · draft restored' : ''}`;
  els.composerTitle.textContent = source ? 'Edit pin' : 'Drop a pin';
  /* Say when the spot was pulled onto a wall, so the move never looks like a
     mis-aimed tap. */
  els.composerWhere.textContent = activeSnapped ? `on the wall at ${area}` : `near ${area}`;
  els.composerWhere.classList.toggle('is-snapped', Boolean(activeSnapped));
  els.caption.value = saved ? saved.caption : freshCaption;
  els.number.value = state.draft.number;
  els.savePin.textContent = source ? 'Update Pin' : 'Add';
  els.savePin.classList.toggle('btn--primary', Boolean(source));
  els.nextPinBtn.hidden = Boolean(source);
  activeDraft = {
    key,
    initial: saved?.initial ?? baseline,
    snapped: activeSnapped,
  };
  syncColours();
  updateNumberField();
  syncComposerDraft();
  state.composing = true;
  render();
  openedAt = performance.now();
  rememberDialogOpener(els.composer, composerOpenerFallback);
  els.composer.showModal();
  els.composer.focus({ preventScroll: true });
}

export let openedAt = 0;

export function closeComposer() {
  if (!els.composer.open) return;
  const kept = keepDraftBeforeClose();
  els.composer.close();
  if (kept) showDraftKeptToast(kept);
}

export function resetComposer() {
  const kept = keepDraftBeforeClose();
  const resume = resumePickingOnClose;
  resumePickingOnClose = false;
  clearEditingState();
  state.composing = false;
  closeColourPicker();
  syncComposerDraft();
  if (resume) {
    state.picking = true;
    state.addingNext = true;
    state.moving = false;
    state.editingIndex = null;
    els.pickText.textContent = pickMessage(false);
    render();
    flushRemoteChange();
    els.viewport.focus({ preventScroll: true });
    announce(els.pickText.textContent);
    previewAtCursor();
    return;
  }
  stopPicking();
  render();
  flushRemoteChange();
  restoreDialogFocus(els.composer);
  if (kept) showDraftKeptToast(kept);
}

/** @param {SubmitEvent} event */
export function submitPin(event) {
  event.preventDefault();
  if (!state.draft) return;

  const caption = els.caption.value.trim().slice(0, MAX_NOTE);
  /** @type {Pin} */
  const pin = {
    x: state.draft.x,
    y: state.draft.y,
    colour: state.draft.colour,
    number: state.draft.number,
    caption,
  };

  const editingIndex = state.editingIndex;
  const previous = editingIndex !== null ? state.pins[editingIndex] : null;
  const editing = Boolean(previous);
  const next = !editing && event.submitter === els.nextPinBtn;
  if (previous?.done) pin.done = true;
  const draftKey = activeDraft?.key ?? null;
  activeDraft = null;
  if (draftKey) savedDrafts.delete(draftKey);
  clearEditingState();
  /* New pins save without selecting anything: Add and Next Pin leave the
     board still, and the toast is the confirmation. */

  const { remote, separateCopy } = remoteCopyContext();
  const look = lookFor(colourFor(pin.colour));
  const name = `${look.label}${pin.number ? ` ${pin.number}` : ''}`;

  if (editingIndex !== null && previous) {
    commit(`edit of ${name}`);
    state.pins[editingIndex] = pin;
    state.selected = editingIndex;
  } else {
    commit(`pin ${name}`);
    state.pins.push(pin);
    state.selected = null;
  }

  const copyWhere = saveBoardEdit(separateCopy, remote);
  if (next) resumePickingOnClose = true;
  closeComposer();
  render();
  if (editing) {
    relayout();
    centreOn(pin.x, pin.y, Math.max(state.zoom, 1.45), true);
  }
  const area = cap(areaNameAt(pin.x, pin.y));
  toast(`${editing ? 'Pin updated' : `${area} pinned`}${copyWhere}`);
}

/* --------------------------------------------------------------- actions --- */

/* Moving only changes the pin's spot; every other detail stays put. */
/** @param {{ x: number, y: number }} spot */
export function moveSelectedPin(spot) {
  const index = state.editingIndex;
  const current = index !== null ? state.pins[index] : null;
  if (index === null || !current) {
    stopPicking();
    return;
  }
  const pin = { ...current, x: spot.x, y: spot.y };
  const look = lookFor(colourFor(pin.colour));
  const name = `${look.label}${pin.number ? ` ${pin.number}` : ''}`;
  const { remote, separateCopy } = remoteCopyContext();

  commit(`move of ${name}`);
  state.pins[index] = pin;
  state.selected = index;
  const copyWhere = saveBoardEdit(separateCopy, remote);
  stopPicking();
  relayout();
  centreOn(pin.x, pin.y, Math.max(state.zoom, 1.45), true);
  const area = cap(areaNameAt(pin.x, pin.y));
  toast(`Moved to ${area}${copyWhere}`);
}

export function startPicking({ moving = false, message = '' } = {}) {
  closeCardMenu();
  state.clusterChooser = null;
  resumePickingOnClose = false;
  state.addingNext = false;
  if (!moving && state.pins.length >= MAX_PINS) {
    toast(`That's ${MAX_PINS} pins - the limit for one link`);
    return;
  }
  if (!moving) {
    const saved = savedDrafts.get('new');
    if (saved) {
      openComposer(saved.x, saved.y, null, saved.snapped);
      return;
    }
  }
  pickingOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  pickingFallback = pickingFallbackTarget(Boolean(moving));
  state.picking = true;
  state.moving = Boolean(moving && state.selected !== null);
  state.editingIndex = state.moving ? state.selected : null;
  els.pickText.textContent = message || pickMessage(state.moving);
  render();
  els.viewport.focus({ preventScroll: true });
  announce(els.pickText.textContent);
  /* A mouse is already resting somewhere: show that spot straight away rather
     than waiting for the first move. */
  previewAtCursor();
}

/** @param {{ restoreFocus?: boolean }} [options] */
export function stopPicking({ restoreFocus = false } = {}) {
  const opener = pickingOpener;
  const fallback = pickingFallback;
  pickingOpener = null;
  pickingFallback = null;
  if (!state.picking) {
    if (restoreFocus && !focusWhenVisible(opener)) focusWhenVisible(fallback);
    return;
  }
  hideAim();
  clearPickingState();
  els.pickText.textContent = 'Tap the plan to place a pin';
  render();
  flushRemoteChange();
  if (restoreFocus && !focusWhenVisible(opener)) focusWhenVisible(fallback);
}

export function previewAtCursor() {
  if (!state.picking || pointers.size) return;
  /* A touch screen has no resting cursor, so entering picking shows nothing
     until it is pressed. Ask whether a cursor has actually been seen rather
     than trusting a media query: a headless or remote browser can report the
     pointer as coarse while still sending real mouse moves. */
  if (cursorState.coarse.matches && !cursorState.sawMouse) return;
  /* The cursor is usually known from the last move over the plan. A mouse that
     has not been over it yet still deserves a preview, so fall back to the
     middle of the visible plan rather than leaving the board bare. */
  const at = cursorState.last ? normalisedAt(cursorState.last.x, cursorState.last.y) : null;
  const point =
    at ||
    (() => {
      const centre = screenCentre();
      if (!state.baseW || !state.baseH) return null;
      const x = (centre.x - state.tx) / (state.baseW * state.zoom);
      const y = (centre.y - state.ty) / (state.baseH * state.zoom);
      return x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { x, y } : null;
    })();
  if (point) showAim(point);
  else hideAim();
}
