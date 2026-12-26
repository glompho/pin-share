/**
 * Collections and their browser storage.
 *
 * No DOM. `build.mjs` inlines this file beside `board.mjs`, and the unit tests
 * import it directly, so cleaning, limits, migration and merges are exercised
 * without a browser.
 */
import { boardHash, cleanPins } from './board.mjs';

export const COLLECTIONS_KEY = 'pinboard.collections.v1';
export const LEGACY_SAVED_KEY = 'pinboard.saved.v1';
export const MAX_COLLECTIONS = 25;
export const NEW_NAME = 'New collection';
export const LINK_NAME = 'Shared collection';
export const IMPORTED_COLLECTION_NAME = 'Imported collection';

const copyPins = (pins) => pins.map((pin) => ({ ...pin }));

function defaultStorage() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

export function cleanCollection(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const id = String(entry.id || '');
  if (!id) return null;
  const savedAt = Number(entry.savedAt) || 0;
  const keep = {
    id,
    name: String(entry.name || 'Untitled').slice(0, 40),
    savedAt,
    /* Older records predate the creation date; their last-saved stamp is the
       best creation date they have. */
    createdAt: Number(entry.createdAt) || savedAt,
    /* A collection may be empty: a new one starts that way, and clearing the
       board leaves one behind rather than deleting it. */
    pins: cleanPins(entry.pins),
  };
  /* A changed version imported under an id already held is kept as a copy.
     Remember which original it came from so importing the same file again
     recognises its own copy instead of making a new one each time. */
  if (typeof entry.importedFrom === 'string' && entry.importedFrom) {
    keep.importedFrom = entry.importedFrom.slice(0, 80);
  }
  if (typeof entry.importedVersion === 'string' && entry.importedVersion) {
    keep.importedVersion = entry.importedVersion.slice(0, 16);
  }
  return keep;
}

export function cleanStore(value) {
  const items = Array.isArray(value && value.items)
    ? value.items.map(cleanCollection).filter(Boolean).slice(0, MAX_COLLECTIONS)
    : [];
  const current = items.some((entry) => entry.id === value.current)
    ? value.current
    : (items[0] ? items[0].id : null);
  return { current, items };
}

export function collectionById(store, id) {
  return store.items.find((entry) => entry.id === id) || null;
}

/* Rows are told apart by name, so a name already in use gains a number rather
   than repeating silently. */
export function uniqueName(base, items) {
  const taken = new Set(items.map((entry) => entry.name));
  if (!taken.has(base)) return base;
  for (let n = 2; n < 100; n += 1) {
    const candidate = `${base} ${n}`.slice(0, 40);
    if (!taken.has(candidate)) return candidate;
  }
  return base.slice(0, 40);
}

export function newId(items = []) {
  const taken = new Set(items.map((entry) => entry.id));
  let id = '';
  do {
    id = `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  } while (taken.has(id));
  return id;
}

export function samePins(a, b) {
  return Boolean(a && b)
    && a.pins.length === b.pins.length
    && boardHash(a.pins, 0) === boardHash(b.pins, 0);
}

/* Compare what a person would call the collection's contents. savedAt and
   createdAt do not change what is inside it. */
export function sameCollection(a, b) {
  return samePins(a, b) && a.name === b.name;
}

/* A short fingerprint of a source version (name and pins). Remembering it on
   an imported copy lets a later import recognise the version it came from even
   after the copy itself has been edited. FNV-1a is enough for identity here;
   this is not a security boundary. */
function sourceVersion(entry) {
  const text = `${entry.name}\n${boardHash(entry.pins, 0)}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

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
function migrateLegacy(storage) {
  try {
    const raw = JSON.parse(storage.getItem(LEGACY_SAVED_KEY) || '[]');
    if (!Array.isArray(raw) || !raw.length) return { current: null, items: [] };
    const store = cleanStore({ items: raw, current: raw[0] && raw[0].id });
    if (writeCollections(store, storage)) storage.removeItem(LEGACY_SAVED_KEY);
    return store;
  } catch {
    return { current: null, items: [] };
  }
}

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

/* Edit the named collection, never whichever one another tab last selected.
   Returns the unchanged store and a null entry when the collection is gone. */
export function savePinsInStore(store, id, pins, now = Date.now()) {
  const found = collectionById(store, id);
  if (!found) return { store, entry: null };
  const entry = { ...found, savedAt: now, pins: copyPins(pins) };
  return {
    store: {
      current: store.current,
      items: store.items.map((item) => (item.id === id ? entry : item)),
    },
    entry,
  };
}

export function renameInStore(store, id, name) {
  const clean = String(name || '').trim().slice(0, 40);
  const found = collectionById(store, id);
  if (!clean || !found) return { store, entry: null };
  const entry = { ...found, name: clean };
  return {
    store: {
      current: store.current,
      items: store.items.map((item) => (item.id === id ? entry : item)),
    },
    entry,
  };
}

export function removeFromStore(store, id) {
  const index = store.items.findIndex((entry) => entry.id === id);
  if (index < 0) return { store, entry: null, index: -1 };
  const entry = store.items[index];
  const items = store.items.filter((candidate) => candidate.id !== id);
  let current = store.current;
  if (current === id) {
    current = items[index] ? items[index].id : (items[index - 1] ? items[index - 1].id : null);
  }
  return { store: { current, items }, entry, index };
}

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
export function mergeIntoStore(store, incoming) {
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
    const alreadyHeld = items.some((item) => (
      (item.id === entry.id && sameCollection(item, entry))
      || (item.importedFrom === sourceId
        && (item.importedVersion === version
          || (!item.importedVersion && samePins(item, entry))))
    ));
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
        name: uniqueName(`${entry.name} (imported)`, items),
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
