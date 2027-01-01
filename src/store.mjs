// @ts-check
/**
 * Collections and their browser storage.
 *
 * No DOM. `build.mjs` inlines this file beside `board.mjs`, and the unit tests
 * import it directly, so cleaning, limits, migration and merges are exercised
 * without a browser.
 *
 * @typedef {import('./types.js').Pin} Pin
 * @typedef {import('./types.js').Collection} Collection
 * @typedef {import('./types.js').Store} Store
 * @typedef {import('./types.js').KeyValueStorage} KeyValueStorage
 */
import { boardHash, cleanPins, copyPins, samePinList } from './board.mjs';
import { t } from './copy.mjs';

export const COLLECTIONS_KEY = 'pinboard.collections.v1';
export const LEGACY_SAVED_KEY = 'pinboard.saved.v1';
export const MAX_COLLECTIONS = 100;
export const MAX_NAME = 40;
export const NEW_NAME = t('collection.newName');
export const LINK_NAME = t('collection.linkName');
export const IMPORTED_COLLECTION_NAME = t('collection.importedName');

const MAX_IMPORTED_FROM = 80;
const MAX_IMPORTED_VERSION = 16;

/**
 * Trim a collection name to the stored limit.
 * @param {unknown} value
 * @returns {string}
 */
export function cleanName(value) {
  return String(value || '')
    .trim()
    .slice(0, MAX_NAME);
}

/** @returns {KeyValueStorage|null} */
function defaultStorage() {
  try {
    const host = /** @type {typeof globalThis & { localStorage?: KeyValueStorage }} */ (globalThis);
    return host.localStorage || null;
  } catch {
    return null;
  }
}

/**
 * @param {unknown} entry
 * @returns {Collection|null}
 */
export function cleanCollection(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const candidate = /** @type {Record<string, unknown>} */ (entry);
  const id = String(candidate.id || '');
  if (!id) return null;
  const savedAt = Number(candidate.savedAt) || 0;
  /** @type {Collection} */
  const keep = {
    id,
    name: String(candidate.name || t('collection.untitled')).slice(0, MAX_NAME),
    savedAt,
    /* Older records predate the creation date; their last-saved stamp is the
       best creation date they have. */
    createdAt: Number(candidate.createdAt) || savedAt,
    /* A collection may be empty: a new one starts that way, and clearing the
       board leaves one behind rather than deleting it. */
    pins: cleanPins(candidate.pins),
  };
  /* A changed version imported under an id already held is kept as a copy.
     Remember which original it came from so importing the same file again
     recognises its own copy instead of making a new one each time. */
  if (typeof candidate.importedFrom === 'string' && candidate.importedFrom) {
    keep.importedFrom = candidate.importedFrom.slice(0, MAX_IMPORTED_FROM);
  }
  if (typeof candidate.importedVersion === 'string' && candidate.importedVersion) {
    keep.importedVersion = candidate.importedVersion.slice(0, MAX_IMPORTED_VERSION);
  }
  return keep;
}

/**
 * @param {unknown} value
 * @returns {Store}
 */
export function cleanStore(value) {
  const candidate = value && typeof value === 'object' ? /** @type {Record<string, unknown>} */ (value) : {};
  /** @type {Collection[]} */
  const items = [];
  if (Array.isArray(candidate.items)) {
    for (const raw of candidate.items) {
      const entry = cleanCollection(raw);
      if (!entry) continue;
      items.push(entry);
      if (items.length === MAX_COLLECTIONS) break;
    }
  }
  const wanted = typeof candidate.current === 'string' ? candidate.current : null;
  const current = wanted && items.some((entry) => entry.id === wanted) ? wanted : items[0] ? items[0].id : null;
  return { current, items };
}

/**
 * @param {Store} store
 * @param {string|null} id
 * @returns {Collection|null}
 */
export function collectionById(store, id) {
  return store.items.find((entry) => entry.id === id) || null;
}

/* Rows are told apart by name, so a name already in use gains a number rather
   than repeating silently. */
/**
 * @param {string} base
 * @param {Collection[]} items
 * @returns {string}
 */
export function uniqueName(base, items) {
  const taken = new Set(items.map((entry) => entry.name));
  if (!taken.has(base)) return base;
  for (let n = 2; n < 100; n += 1) {
    const candidate = `${base} ${n}`.slice(0, MAX_NAME);
    if (!taken.has(candidate)) return candidate;
  }
  return base.slice(0, MAX_NAME);
}

/**
 * @param {Collection[]} [items]
 * @returns {string}
 */
function newId(items = []) {
  const taken = new Set(items.map((entry) => entry.id));
  let id = '';
  do {
    id = `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  } while (taken.has(id));
  return id;
}

/**
 * @param {Collection|null|undefined} a
 * @param {Collection|null|undefined} b
 * @returns {boolean}
 */
function samePins(a, b) {
  if (!a || !b) return false;
  return samePinList(a.pins, b.pins);
}

/* Compare what a person would call the collection's contents. savedAt and
   createdAt do not change what is inside it. */
/**
 * @param {Collection|null|undefined} a
 * @param {Collection|null|undefined} b
 * @returns {boolean}
 */
export function sameCollection(a, b) {
  if (!a || !b) return false;
  return samePins(a, b) && a.name === b.name;
}

/* A short fingerprint of a source version (name and pins). Remembering it on
   an imported copy lets a later import recognise the version it came from even
   after the copy itself has been edited. FNV-1a is enough for identity here;
   this is not a security boundary. */
/**
 * @param {Collection} entry
 * @returns {string}
 */
function sourceVersion(entry) {
  const text = `${entry.name}\n${boardHash(entry.pins, 0)}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * @param {Store} store
 * @param {KeyValueStorage|null} [storage]
 * @returns {boolean}
 */
export function writeCollections(store, storage = defaultStorage()) {
  if (!storage) return false;
  try {
    storage.setItem(COLLECTIONS_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

/* The old shape was a bare array of "sets". Adopt it once so nobody loses what
   they had saved before the names changed. The old key is removed only after
   the new value was written, so a failed migration can be retried. */
/**
 * @param {KeyValueStorage} storage
 * @returns {Store}
 */
function migrateLegacy(storage) {
  try {
    const raw = JSON.parse(storage.getItem(LEGACY_SAVED_KEY) || '[]');
    if (!Array.isArray(raw) || !raw.length) return { current: null, items: [] };
    const store = cleanStore({ items: raw, current: raw[0]?.id });
    if (writeCollections(store, storage)) storage.removeItem(LEGACY_SAVED_KEY);
    return store;
  } catch {
    return { current: null, items: [] };
  }
}

/**
 * @param {KeyValueStorage|null} [storage]
 * @returns {Store}
 */
export function readCollections(storage = defaultStorage()) {
  if (!storage) return { current: null, items: [] };
  try {
    const raw = storage.getItem(COLLECTIONS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.items)) return cleanStore(parsed);
    }
  } catch {
    /* a broken value reads as empty below */
  }
  return migrateLegacy(storage);
}

/* Add a collection to a copy of the store. At the limit it refuses rather than
   evicting the oldest: the caller can then tell the user and leave everything
   that is already saved alone. */
/**
 * @param {Store} store
 * @param {string} name
 * @param {Pin[]} pins
 * @param {{ makeCurrent?: boolean, now?: number }} [options]
 * @returns {{ ok: boolean, reason?: string, store: Store, entry: Collection|null }}
 */
export function addCollectionToStore(store, name, pins, { makeCurrent = true, now = Date.now() } = {}) {
  if (store.items.length >= MAX_COLLECTIONS) {
    return { ok: false, reason: 'full', store, entry: null };
  }
  const items = store.items.slice();
  const entry = {
    id: newId(items),
    name: uniqueName(name, items),
    savedAt: now,
    createdAt: now,
    pins: copyPins(pins),
  };
  items.unshift(entry);
  return {
    ok: true,
    store: { current: makeCurrent ? entry.id : store.current, items },
    entry,
  };
}

/**
 * @param {Store} store
 * @param {string|null} id
 * @param {Collection} entry
 * @returns {Store}
 */
function replaceEntry(store, id, entry) {
  return {
    current: store.current,
    items: store.items.map((item) => (item.id === id ? entry : item)),
  };
}

/* Edit the named collection, never whichever one another tab last selected.
   Returns the unchanged store and a null entry when the collection is gone. */
/**
 * @param {Store} store
 * @param {string|null} id
 * @param {Pin[]} pins
 * @param {number} [now]
 * @returns {{ store: Store, entry: Collection|null }}
 */
export function savePinsInStore(store, id, pins, now = Date.now()) {
  const found = collectionById(store, id);
  if (!found) return { store, entry: null };
  const entry = { ...found, savedAt: now, pins: copyPins(pins) };
  return { store: replaceEntry(store, id, entry), entry };
}

/**
 * @param {Store} store
 * @param {string|null} id
 * @param {unknown} name
 * @returns {{ store: Store, entry: Collection|null }}
 */
export function renameInStore(store, id, name) {
  const clean = cleanName(name);
  const found = collectionById(store, id);
  if (!clean || !found) return { store, entry: null };
  const entry = { ...found, name: clean };
  return { store: replaceEntry(store, id, entry), entry };
}

/**
 * @param {Store} store
 * @param {string} id
 * @returns {{ store: Store, entry: Collection|null, index: number }}
 */
export function removeFromStore(store, id) {
  const index = store.items.findIndex((entry) => entry.id === id);
  if (index < 0) return { store, entry: null, index: -1 };
  const entry = store.items[index];
  const items = store.items.filter((candidate) => candidate.id !== id);
  let current = store.current;
  if (current === id) {
    current = items[index] ? items[index].id : items[index - 1] ? items[index - 1].id : null;
  }
  return { store: { current, items }, entry, index };
}

/**
 * @param {Store} store
 * @param {Collection} entry
 * @param {number} index
 * @returns {{ ok: boolean, reason?: string, store: Store }}
 */
export function restoreToStore(store, entry, index) {
  if (store.items.some((item) => item.id === entry.id)) {
    return { ok: false, reason: 'exists', store };
  }
  if (store.items.length >= MAX_COLLECTIONS) {
    return { ok: false, reason: 'full', store };
  }
  const at = index >= 0 && index <= store.items.length ? index : store.items.length;
  const items = store.items.slice();
  items.splice(at, 0, entry);
  return { ok: true, store: { current: store.current, items } };
}

/* Add incoming collections without evicting anything.
   - The same id, name and pins already held is skipped.
   - A source version already kept as an imported copy is skipped even if that
     copy has since been edited, so re-importing a file is idempotent.
   - Any other changed version under a held id (including a name-only change)
     is kept as an "(imported)" copy under a new id, so neither is lost.
   - A new collection whose name is taken is numbered by uniqueName.
   Anything over the limit is counted and reported, never silently dropped from
   the store. */
/**
 * @param {Store} store
 * @param {unknown[]} incoming
 * @returns {{ store: Store, added: number, copied: number, identical: number, skippedFull: number, skippedInvalid: number }}
 */
export function mergeIntoStore(store, incoming) {
  /** @type {Collection[]} */
  const items = store.items.slice();
  let added = 0;
  let copied = 0;
  let identical = 0;
  let skippedFull = 0;
  let skippedInvalid = 0;

  for (const candidate of incoming) {
    const entry = cleanCollection(candidate);
    if (!entry) {
      skippedInvalid += 1;
      continue;
    }
    const sourceId = entry.importedFrom || entry.id;
    const version = sourceVersion(entry);
    const alreadyHeld = items.some(
      (item) =>
        (item.id === entry.id && sameCollection(item, entry)) ||
        (item.importedFrom === sourceId &&
          (item.importedVersion === version || (!item.importedVersion && samePins(item, entry)))),
    );
    if (alreadyHeld) {
      identical += 1;
      continue;
    }
    if (items.length >= MAX_COLLECTIONS) {
      skippedFull += 1;
      continue;
    }
    const idConflict = items.some((item) => item.id === entry.id);
    if (idConflict) {
      const copy = {
        id: newId(items),
        name: uniqueName(`${entry.name}${t('collection.importedSuffix')}`, items),
        savedAt: entry.savedAt,
        createdAt: entry.createdAt,
        pins: entry.pins,
        importedFrom: sourceId,
        importedVersion: version,
      };
      items.unshift(copy);
      copied += 1;
    } else {
      items.unshift({ ...entry, name: uniqueName(entry.name, items) });
      added += 1;
    }
  }
  return {
    store: { current: store.current, items },
    added,
    copied,
    identical,
    skippedFull,
    skippedInvalid,
  };
}
