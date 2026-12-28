import {
  COLOURS,
  cleanNumber,
  colourFor,
  detectColour,
  detectNumber,
  MAX_NOTE,
  MAX_PINS,
  nextNumber,
  OFF_PISTE,
} from './board.mjs';
import { flushRemoteChange, remoteCopyContext, saveBoardEdit } from './collections-ui.mjs';
import {
  cap,
  clearEditingState,
  clearPickingState,
  cursorState,
  els,
  hideAim,
  lookFor,
  nearestArea,
  normalisedAt,
  pointers,
  showAim,
  state,
} from './core.mjs';
import { toast } from './feedback.mjs';
import { commit } from './history.mjs';
import { renderMarkers } from './markers.mjs';
import { centreOn, closeCardMenu, pickMessage, relayout, render, screenCentre } from './runtime.mjs';
/**
 * The composer, picking mode and the pin actions that use them.
 *
 * @typedef {import('./types.js').Pin} Pin
 */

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
    button.addEventListener('click', () => selectColour(colour.id));
    frag.append(button);
  }

  els.colours.append(frag);
}

/* Circuit and number are chips under the note. Each opens its own small
   editor only when the note did not already supply the value. */
/** @param {{ focus?: HTMLElement | null }} [options] */
export function closeMetaPopover({ focus = null } = {}) {
  els.colourPicker.hidden = true;
  els.numberEditor.hidden = true;
  els.colourChip.setAttribute('aria-expanded', 'false');
  els.numberChip.setAttribute('aria-expanded', 'false');
  if (focus) focus.focus({ preventScroll: true });
}

/** @param {'colour' | 'number'} which */
export function toggleMetaPopover(which) {
  if (!state.draft) return;
  const picker = which === 'colour' ? els.colourPicker : els.numberEditor;
  const chip = which === 'colour' ? els.colourChip : els.numberChip;
  const opening = picker.hidden;
  closeMetaPopover();
  if (!opening) return;
  picker.hidden = false;
  chip.setAttribute('aria-expanded', 'true');
  if (which === 'number') {
    els.number.focus({ preventScroll: true });
    els.number.select();
  }
}

/**
 * @param {string | null} id
 * @param {{ picked?: boolean }} [options]
 */
export function selectColour(id, { picked = true } = {}) {
  if (!state.draft) return;
  state.draft.colour = id;
  if (picked) {
    state.draft.colourPicked = true;
    state.draft.colourDetected = false;
  }
  syncColours();
  if (picked) closeMetaPopover({ focus: els.colourChip });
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
  updateNumberHint();
  renderMarkers();
}

export function updateNumberHint() {
  const guessed = Boolean(state.draft && !state.draft.numberPicked && state.draft.numberDetected && state.draft.number);
  els.numberHint.hidden = !guessed;
  els.numberChip.classList.toggle('is-detected', guessed);
  const number = state.draft?.number ? state.draft.number : '';
  els.numberChipText.textContent = number || 'None';
  els.numberChip.setAttribute(
    'aria-label',
    `Number: ${number || 'none'}${guessed ? ', picked up from your note' : ''}`,
  );
}

export function syncColours() {
  const selected = state.draft ? state.draft.colour : null;
  for (const raw of els.colours.querySelectorAll('.colour')) {
    const button = /** @type {HTMLButtonElement} */ (raw);
    const on = button.dataset.colour === (selected || '');
    button.classList.toggle('is-selected', on);
    button.setAttribute('aria-checked', String(on));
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
 * @param {number} x
 * @param {number} y
 * @param {Pin | null} source
 * @param {boolean} [snapped]
 */
export function openComposer(x, y, source, snapped = false) {
  closeCardMenu();
  closeMetaPopover();
  const last = state.pins[state.pins.length - 1];
  const inherit = !source && last && last.colour && last.number ? last : null;
  const colourBase = source ? source.colour : inherit ? inherit.colour : null;
  const numberBase = source ? source.number : inherit ? nextNumber(inherit.number) : '';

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

  const area = cap(nearestArea(x, y));
  els.composerEyebrow.textContent = source ? 'Your pin' : 'New pin';
  els.composerTitle.textContent = source ? 'Edit pin' : 'Drop a pin';
  /* Say when the spot was pulled onto a wall, so the move never looks like a
     mis-aimed tap. */
  els.composerWhere.textContent = snapped ? `on the wall at ${area}` : `near ${area}`;
  els.composerWhere.classList.toggle('is-snapped', Boolean(snapped));
  els.caption.value = source ? source.caption : '';
  els.number.value = state.draft.number;
  els.savePin.textContent = source ? 'Update Pin' : 'Add Pin';

  if (!state.draft.colourPicked) {
    const found = detectColour(els.caption.value);
    state.draft.colour = found || colourBase;
    state.draft.colourDetected = Boolean(found);
  }
  if (!state.draft.numberPicked) {
    const found = detectNumber(els.caption.value);
    state.draft.number = found || numberBase;
    state.draft.numberDetected = Boolean(found);
    els.number.value = state.draft.number;
  }
  syncColours();
  updateNumberHint();
  state.composing = true;
  render();
  openedAt = performance.now();
  els.composer.showModal();
  els.composer.focus({ preventScroll: true });
}

export let openedAt = 0;

export function closeComposer() {
  if (els.composer.open) els.composer.close();
}

export function resetComposer() {
  clearEditingState();
  state.composing = false;
  closeMetaPopover();
  stopPicking();
  render();
  flushRemoteChange();
}

/** @param {Event} event */
export function submitPin(event) {
  event.preventDefault();
  if (!state.draft) return;

  const caption = els.caption.value.trim().slice(0, MAX_NOTE);
  const pin = {
    x: state.draft.x,
    y: state.draft.y,
    colour: state.draft.colour,
    number: state.draft.number,
    caption,
  };

  const editingIndex = state.editingIndex;
  const editing = editingIndex !== null && Boolean(state.pins[editingIndex]);
  clearEditingState();
  /* Saving does not reopen a card that was put away: the pin lands selected
     and the toast says so, which is the confirmation the card was giving. */

  const { remote, separateCopy } = remoteCopyContext();
  const look = lookFor(colourFor(pin.colour));
  const name = `${look.label}${pin.number ? ` ${pin.number}` : ''}`;

  if (editing) {
    commit(`edit of ${name}`);
    state.pins[editingIndex] = pin;
    state.selected = editingIndex;
  } else {
    commit(`pin ${name}`);
    state.pins.push(pin);
    state.selected = state.pins.length - 1;
  }

  const copyWhere = saveBoardEdit(separateCopy, remote);
  closeComposer();
  render();
  relayout();
  centreOn(pin.x, pin.y, Math.max(state.zoom, 1.45), true);
  const area = cap(nearestArea(pin.x, pin.y));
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
  const area = cap(nearestArea(pin.x, pin.y));
  toast(`Moved to ${area}${copyWhere}`);
}

export function startPicking({ moving = false, message = '' } = {}) {
  closeCardMenu();
  if (!moving && state.pins.length >= MAX_PINS) {
    toast(`That’s ${MAX_PINS} pins — the limit for one link`);
    return;
  }
  state.picking = true;
  state.moving = Boolean(moving && state.selected !== null);
  state.editingIndex = state.moving ? state.selected : null;
  els.pickText.textContent = message || pickMessage(state.moving);
  render();
  els.viewport.focus({ preventScroll: true });
  /* A mouse is already resting somewhere: show that spot straight away rather
     than waiting for the first move. */
  previewAtCursor();
}

export function stopPicking() {
  if (!state.picking) return;
  hideAim();
  clearPickingState();
  els.pickText.textContent = 'Tap the plan to place a pin';
  render();
  flushRemoteChange();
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
