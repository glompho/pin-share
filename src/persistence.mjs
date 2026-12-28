import { boardHash } from './board.mjs';
import { state } from './core.mjs';
import { setSaveProblem } from './feedback.mjs';
import {
  addCollectionToStore,
  collectionById,
  NEW_NAME,
  readCollections,
  savePinsInStore,
  writeCollections,
} from './store.mjs';
/**
 * Collection persistence helpers: current collection lookup, naming and saving.
 * No feature-module imports; shared by history, collections UI and render.
 *
 * @typedef {import('./types.js').Store} Store
 * @typedef {import('./types.js').Collection} Collection
 * @typedef {import('./types.js').Pin} Pin
 */
/* ----------------------------------------------------------------- render --- */

export function boardTitle() {
  const entry = currentCollection();
  if (entry) return entry.name;
  return state.pins.length ? 'Unsaved collection' : 'New collection';
}

/* ---------------------------------------------------------- collections --- */

/* A collection is a named set of pins kept in this browser — and the board you
   are looking at is always one of them. It saves as you edit, so there is no
   separate "save a copy" step to explain: naming something is renaming the
   board you are on. Opening a link makes a collection rather than overwriting
   the current one, because a link is somebody else's board arriving in yours. */
/**
 * @param {Store} [store]
 * @returns {Collection|null}
 */
export function currentCollection(store = readCollections()) {
  return state.collectionId ? collectionById(store, state.collectionId) : null;
}

/** @param {Store} store */
export function writeStore(store) {
  if (writeCollections(store)) return true;
  setSaveProblem('write');
  return false;
}

/* Make a collection and adopt it. `pins` may be empty — a new collection starts
   with nothing on the board. Nothing already saved is ever evicted to fit it. */
/**
 * @param {string} name
 * @param {Pin[]} pins
 * @param {{ makeCurrent?: boolean }} [options]
 */
export function addCollection(name, pins, { makeCurrent = true } = {}) {
  const result = addCollectionToStore(readCollections(), name, pins, { makeCurrent });
  if (!result.ok) return result;
  if (!writeCollections(result.store)) {
    setSaveProblem('write');
    return { ok: false, reason: 'write', store: result.store, entry: result.entry };
  }
  if (makeCurrent && result.entry) {
    state.collectionId = result.entry.id;
    state.detached = null;
  }
  return result;
}

/* Keep the active collection in step with the board. Called after every edit
   instead of asking the user to save one. Returns false when the edit is only
   in the page and the link, not in Saved. */
export function saveCurrentCollection() {
  if (state.collectionId === null) {
    if (!state.pins.length) {
      setSaveProblem('');
      return true;
    }
    const added = addCollection(state.pendingCollectionName || NEW_NAME, state.pins);
    if (!added.ok) {
      setSaveProblem(added.reason);
      return false;
    }
    state.pendingCollectionName = '';
    setSaveProblem('');
    return true;
  }

  const saved = savePinsInStore(readCollections(), state.collectionId, state.pins);
  if (!saved.entry) {
    /* The collection vanished underneath this board. Keep the board on screen
       and try to save it as a new collection rather than writing it into a
       different one that happens to be current in storage. */
    state.collectionId = null;
    state.pendingCollectionName = NEW_NAME;
    return saveCurrentCollection();
  }
  if (!writeCollections(saved.store)) {
    setSaveProblem('write');
    return false;
  }
  setSaveProblem('');
  return true;
}

/**
 * @param {Pin[]} a
 * @param {Pin[]} b
 * @returns {boolean}
 */
export const sameBoard = (a, b) => a.length === b.length && boardHash(a, 0) === boardHash(b, 0);
