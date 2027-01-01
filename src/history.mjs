import { copyPins } from './board.mjs';
import { t } from './copy.mjs';
import { clearEditingState, els, state, writeHash } from './core.mjs';
import { toast } from './feedback.mjs';
import { saveCurrentCollection } from './persistence.mjs';
import { centreOn, endZoomPeek, focusPin, relayout, render } from './runtime.mjs';

/**
 * Undo and redo snapshots for the board.
 *
 * @typedef {import('./types.js').Pin} Pin
 * @typedef {Object} UndoStep
 * @property {Pin[]} pins
 * @property {number|null} selected
 * @property {string} label
 * @typedef {Omit<UndoStep, 'label'>} UndoSnapshot
 */

/* ------------------------------------------------------------ undo / redo --- */

/* Every change to the board captures the pins and selection *before* it runs,
   so Undo can put the board back exactly. A step is a snapshot, not a diff:
   boards are at most 40 pins, so the memory is trivial and restoring one can
   never leave a half-applied change behind. Redo is the mirror: undoing moves
   the current snapshot onto the redo pile, and any fresh change clears it. */
const UNDO_LIMIT = 30;

/** @type {UndoStep[]} */
let undoStack = []; // [{ pins: [...], selected, label }]
/** @type {UndoStep[]} */
let redoStack = [];
/* A change that arrives while a snapshot is being restored would record the
   restored board as if the user had done it; this flag suppresses that. */
export let restoring = false;

/** @returns {UndoSnapshot} */
const snapshot = () => ({
  pins: copyPins(state.pins),
  selected: state.selected,
});

/* Record the board as it stands now. Call this before the change, from any
   routine that alters state.pins or state.selected. `label` names the undo in
   the button's tooltip ("Undo delete"). */
/** @param {string} label */
export function commit(label) {
  if (restoring) return;
  undoStack.push({ ...snapshot(), label });
  if (undoStack.length > UNDO_LIMIT) undoStack.shift();
  redoStack = [];
  refreshUndoControls();
}

/* Put a snapshot back on screen: pins, selection, link and layout. */
/** @param {UndoStep} snap */
function applySnapshot(snap) {
  restoring = true;
  state.pins = copyPins(snap.pins);
  state.selected = snap.selected !== null && state.pins[snap.selected] ? snap.selected : null;
  clearEditingState();
  /* Undo restores the board, not the panel: a card put away stays away. */
  state.cardView = 'details';
  writeHash(state.pins);
  render();
  relayout();
  /** @type {Pin|null} */
  const pin = state.selected !== null ? state.pins[state.selected] : null;
  if (pin) focusPin(pin, Math.max(state.zoom, 1.2), true);
  else {
    endZoomPeek();
    centreOn(0.5, 0.5, 1, true);
  }
  restoring = false;
  /* Undo and redo are edits too, so the collection follows them. */
  saveCurrentCollection();
}

/**
 * @param {UndoStep[]} from
 * @param {UndoStep[]} to
 * @param {string} toastKey
 * @param {string} emptyKey
 */
function moveHistory(from, to, toastKey, emptyKey) {
  const step = from.pop();
  if (!step) {
    toast(t(emptyKey));
    return;
  }
  to.push({ ...snapshot(), label: step.label });
  applySnapshot(step);
  toast(t(toastKey, { label: step.label }));
  refreshUndoControls();
}

export function undo() {
  moveHistory(undoStack, redoStack, 'history.undid', 'history.undoNothing');
}

export function redo() {
  moveHistory(redoStack, undoStack, 'history.redid', 'history.redoNothing');
}

/* A fresh link is a new board, not an edit of this one: history would let a
   reader undo their way into someone else's pins. */
export function clearHistory() {
  undoStack = [];
  redoStack = [];
  refreshUndoControls();
}

export function refreshUndoControls() {
  const undoStep = undoStack[undoStack.length - 1];
  const redoStep = redoStack[redoStack.length - 1];
  els.undoBtn.disabled = !undoStep;
  els.redoBtn.disabled = !redoStep;
  const undoName = undoStep ? t('history.undoLabel', { label: undoStep.label }) : t('history.undoNothing');
  const redoName = redoStep ? t('history.redoLabel', { label: redoStep.label }) : t('history.redoNothing');
  els.undoBtn.setAttribute('aria-label', undoName);
  els.undoBtn.title = undoName;
  els.redoBtn.setAttribute('aria-label', redoName);
  els.redoBtn.title = redoName;
  if (undoStep) els.undoBtn.dataset.count = String(undoStack.length);
  else delete els.undoBtn.dataset.count;
}
