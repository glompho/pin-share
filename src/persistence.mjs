import { samePinList } from './board.mjs';
import { t } from './copy.mjs';
import { state } from './core.mjs';
import { setSaveProblem } from './feedback.mjs';
import {
  addCollectionToStore,
  cleanName,
  collectionById,
  NEW_NAME,
  readCollections,
  renameInStore,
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
  return state.pins.length ? t('collection.unsavedName') : t('collection.newName');
}

const DATE_LOCALE = 'en-GB';

/** @param {number} ts @param {number} [now] @returns {string} */
export const formatCreatedDate = (ts, now = Date.now()) => {
  if (!ts) return '';
  const date = new Date(ts);
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return date.toLocaleDateString(
    DATE_LOCALE,
    sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' },
  );
};

/** @param {number} ts @returns {string} */
export const formatFullDate = (ts) => {
  if (!ts) return '';
  return new Date(ts).toLocaleDateString(DATE_LOCALE, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
};

/** @param {number} ts @returns {string} */
export const formatLongDate = (ts) => {
  if (!ts) return '';
  return new Date(ts).toLocaleDateString(DATE_LOCALE, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
};

/** @param {number} count @returns {string} */
export const pinCountLabel = (count) => (count === 1 ? t('common.pinCountOne') : t('common.pinCountMany', { count }));

/** @param {Collection} entry @returns {string} */
export const pinCount = (entry) => pinCountLabel(entry.pins.length);

/**
 * @param {string|null} id
 * @param {unknown} value
 * @returns {{ ok: boolean, reason?: string, entry: Collection|null, previous?: string }}
 */
export function renameStoredCollection(id, value) {
  const name = cleanName(value);
  if (!name) return { ok: false, reason: 'empty', entry: null };
  const store = readCollections();
  const entry = id ? collectionById(store, id) : null;
  if (!entry) return { ok: false, reason: 'missing', entry: null };
  if (entry.name === name) return { ok: true, entry, previous: entry.name };
  const renamed = renameInStore(store, entry.id, name);
  if (!renamed.entry) return { ok: false, reason: 'missing', entry: null };
  if (!writeStore(renamed.store)) return { ok: false, reason: 'write', entry: null };
  return { ok: true, entry: renamed.entry, previous: entry.name };
}

/* Rename the collection on the board. An empty board with no collection yet
   gets one created under the typed name, so editing its title in place is the
   same as naming it in the Saved sheet. */
/**
 * @param {unknown} value
 * @returns {{ ok: boolean, reason?: string, entry: Collection|null, previous?: string, created?: boolean }}
 */
export function renameCurrentCollection(value) {
  const name = cleanName(value);
  if (!name) return { ok: false, reason: 'empty', entry: null };
  const entry = currentCollection();
  if (!entry) {
    if (state.collectionId === null && name === boardTitle()) return { ok: true, entry: null };
    const added = addCollection(name, state.pins, { makeCurrent: true });
    if (!added.ok || !added.entry) {
      const reason = added.reason || 'write';
      if (reason === 'full') setSaveProblem('full');
      return { ok: false, reason, entry: null };
    }
    state.pendingCollectionName = '';
    state.detached = null;
    setSaveProblem('');
    return { ok: true, entry: added.entry, created: true };
  }
  const renamed = renameStoredCollection(entry.id, value);
  if (!renamed.ok) return renamed;
  return { ...renamed, created: false };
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
  if (!writeStore(result.store)) {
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
  if (!writeStore(saved.store)) return false;
  setSaveProblem('');
  return true;
}

/**
 * @param {Pin[]} a
 * @param {Pin[]} b
 * @returns {boolean}
 */
export const sameBoard = samePinList;

/**
 * Compare full local pin state, including the local-only done ticks and
 * personal notes that `sameBoard` deliberately ignores, so cross-tab sync
 * notices local-only saves.
 *
 * @param {Pin[]} a
 * @param {Pin[]} b
 * @returns {boolean}
 */
export function sameBoardState(a, b) {
  if (a.length !== b.length) return false;
  return a.every((pin, index) => {
    const other = b[index];
    return (
      pin.x === other.x &&
      pin.y === other.y &&
      (pin.colour ?? null) === (other.colour ?? null) &&
      pin.number === other.number &&
      pin.caption === other.caption &&
      (pin.personalNote || '') === (other.personalNote || '') &&
      Boolean(pin.done) === Boolean(other.done)
    );
  });
}
