import assert from 'node:assert/strict';
import test from 'node:test';

import {
  addCollectionToStore,
  COLLECTIONS_KEY,
  cleanCollection,
  cleanName,
  cleanStore,
  LEGACY_SAVED_KEY,
  MAX_COLLECTIONS,
  MAX_NAME,
  mergeIntoStore,
  readCollections,
  removeFromStore,
  renameInStore,
  restoreToStore,
  sameCollection,
  savePinsInStore,
  uniqueName,
  writeCollections,
} from '../src/store.mjs';

/**
 * @typedef {import('../src/types.js').Pin} Pin
 * @typedef {import('../src/types.js').Collection} Collection
 * @typedef {import('../src/types.js').KeyValueStorage} KeyValueStorage
 */

/**
 * @param {number} [x]
 * @param {string} [caption]
 * @returns {Pin}
 */
const pin = (x = 0.5, caption = '') => ({ x, y: 0.5, colour: 'blue', number: '1', caption });
/**
 * @param {string} id
 * @param {string} name
 * @param {Pin[]} [pins]
 * @returns {Collection}
 */
const collection = (id, name, pins = [pin()]) => ({ id, name, savedAt: 1, createdAt: 1, pins });

/**
 * @param {Record<string, string>} [initial]
 * @returns {KeyValueStorage & { data: Map<string, string> }}
 */
function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem(key) {
      return data.has(key) ? (data.get(key) ?? null) : null;
    },
    setItem(key, value) {
      data.set(key, String(value));
    },
    removeItem(key) {
      data.delete(key);
    },
  };
}

test('cleanCollection keeps the valid fields and caps text and pins', () => {
  const cleaned = cleanCollection({
    id: 7,
    name: 'x'.repeat(60),
    savedAt: '123',
    createdAt: '456',
    pins: [
      { x: 2, y: -1, colour: 'nope', number: '12345', caption: 'y'.repeat(200) },
      { x: 'bad', y: 1 },
    ],
  });
  assert.deepEqual(cleaned, {
    id: '7',
    name: 'x'.repeat(40),
    savedAt: 123,
    createdAt: 456,
    pins: [{ x: 1, y: 0, colour: null, number: '1234', caption: 'y'.repeat(140) }],
  });
  assert.equal(cleanCollection(null), null);
  assert.equal(cleanCollection({ name: 'no id' }), null);
});

test('createdAt survives saves and falls back to savedAt for old records', () => {
  const legacy = cleanCollection({ id: 'old', name: 'Old', savedAt: 77, pins: [] });
  assert.ok(legacy);
  assert.equal(legacy.createdAt, 77);
  assert.equal(legacy.savedAt, 77);

  const store = { current: 'a', items: [collection('a', 'Alpha', [])] };
  const saved = savePinsInStore(store, 'a', [pin(0.8, 'Edited')], 999);
  assert.ok(saved.entry);
  assert.equal(saved.entry.createdAt, 1);
  assert.equal(saved.entry.savedAt, 999);

  const added = addCollectionToStore(store, 'Beta', [], { now: 42 });
  assert.ok(added.entry);
  assert.equal(added.entry.createdAt, 42);
  assert.equal(added.entry.savedAt, 42);
});

test('cleanStore repairs the current pointer and caps the list', () => {
  const many = Array.from({ length: MAX_COLLECTIONS + 3 }, (_, i) => collection(`c${i}`, `C${i}`));
  const cleaned = cleanStore({ current: 'c2', items: many });
  assert.equal(cleaned.items.length, MAX_COLLECTIONS);
  assert.equal(cleaned.current, 'c2');
  assert.equal(cleanStore({ current: 'missing', items: many }).current, 'c0');
  assert.equal(cleanStore({ current: 'x', items: [] }).current, null);
  assert.deepEqual(cleanStore(null), { current: null, items: [] });
});

test('cleanName trims and caps collection names', () => {
  assert.equal(cleanName('  Sunday project  '), 'Sunday project');
  assert.equal(cleanName(''), '');
  assert.equal(cleanName(null), '');
  assert.equal(cleanName('x'.repeat(80)).length, MAX_NAME);
});

test('uniqueName numbers a taken name and respects the length cap', () => {
  const items = [collection('a', 'Sunday'), collection('b', 'Sunday 2')];
  assert.equal(uniqueName('Sunday', items), 'Sunday 3');
  assert.equal(uniqueName('Friday', items), 'Friday');
  assert.equal(uniqueName('z'.repeat(40), [collection('a', 'z'.repeat(40))]).length, 40);
});

test('a store round-trips through storage and survives broken JSON', () => {
  const storage = memoryStorage();
  const store = { current: 'a', items: [collection('a', 'Alpha')] };
  assert.equal(writeCollections(store, storage), true);
  assert.deepEqual(readCollections(storage), store);

  storage.setItem(COLLECTIONS_KEY, '{broken');
  assert.deepEqual(readCollections(storage), { current: null, items: [] });
});

test('a write that throws reports failure instead of claiming success', () => {
  const storage = {
    getItem() {
      return null;
    },
    setItem() {
      throw new Error('quota');
    },
    removeItem() {},
  };
  assert.equal(writeCollections({ current: null, items: [] }, storage), false);
  assert.equal(writeCollections({ current: null, items: [] }, null), false);
});

test('legacy saved sets migrate once the new value was written', () => {
  const storage = memoryStorage({ [LEGACY_SAVED_KEY]: JSON.stringify([collection('old', 'Old set')]) });
  assert.deepEqual(
    readCollections(storage).items.map((entry) => entry.name),
    ['Old set'],
  );
  assert.equal(storage.getItem(LEGACY_SAVED_KEY), null);
  assert.ok(storage.getItem(COLLECTIONS_KEY));

  const failing = memoryStorage({ [LEGACY_SAVED_KEY]: JSON.stringify([collection('old', 'Old set')]) });
  failing.setItem = () => {
    throw new Error('quota');
  };
  assert.equal(readCollections(failing).items[0].name, 'Old set');
  assert.ok(failing.getItem(LEGACY_SAVED_KEY), 'the old copy stays when the new one could not be written');
});

test('adding a collection makes it current on a copy of the store', () => {
  const store = { current: 'a', items: [collection('a', 'Alpha')] };
  const result = addCollectionToStore(store, 'Alpha', [pin(0.2)], { now: 42 });
  assert.equal(result.ok, true);
  assert.ok(result.entry);
  assert.equal(store.items.length, 1, 'the input store is untouched');
  assert.equal(result.store.items.length, 2);
  assert.equal(result.store.current, result.entry.id);
  assert.equal(result.entry.name, 'Alpha 2');
  assert.equal(result.entry.createdAt, 42);
  assert.equal(result.entry.savedAt, 42);
  assert.notEqual(result.entry.id, 'a');
});

test('adding at the limit refuses instead of evicting the oldest', () => {
  const items = Array.from({ length: MAX_COLLECTIONS }, (_, i) => collection(`c${i}`, `C${i}`));
  const store = { current: 'c0', items };
  const result = addCollectionToStore(store, 'One more', []);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'full');
  assert.equal(result.store, store);
  assert.deepEqual(
    result.store.items.map((entry) => entry.id),
    items.map((entry) => entry.id),
  );
});

test('saving edits the named collection, not whatever is current', () => {
  const store = {
    current: 'b',
    items: [collection('a', 'Alpha', []), collection('b', 'Beta', [])],
  };
  const saved = savePinsInStore(store, 'a', [pin(0.25, 'A')], 99);
  const savedA = saved.store.items.find((entry) => entry.id === 'a');
  const savedB = saved.store.items.find((entry) => entry.id === 'b');
  assert.ok(savedA);
  assert.ok(savedB);
  assert.equal(saved.store.current, 'b', 'the current pointer is left alone');
  assert.equal(savedA.pins[0]?.caption, 'A');
  assert.equal(savedA.savedAt, 99);
  assert.equal(savedB.pins.length, 0);
  assert.equal(store.items[0].pins.length, 0, 'the input store is untouched');
});

test('saving a collection that vanished reports it rather than creating one', () => {
  const store = { current: 'b', items: [collection('b', 'Beta')] };
  const saved = savePinsInStore(store, 'gone', [pin()]);
  assert.equal(saved.entry, null);
  assert.equal(saved.store, store);
});

test('renaming rejects an empty name and keeps the trimmed value', () => {
  const store = { current: 'a', items: [collection('a', 'Alpha')] };
  assert.equal(renameInStore(store, 'a', '   ').entry, null);
  const renamed = renameInStore(store, 'a', '  Sunday  ');
  assert.ok(renamed.entry);
  assert.equal(renamed.entry.name, 'Sunday');
  assert.equal(renamed.store.items[0].name, 'Sunday');
  assert.equal(store.items[0].name, 'Alpha');
});

test('removing the current collection chooses its neighbour', () => {
  const store = {
    current: 'b',
    items: [collection('a', 'A'), collection('b', 'B'), collection('c', 'C')],
  };
  const removed = removeFromStore(store, 'b');
  assert.ok(removed.entry);
  assert.equal(removed.entry.name, 'B');
  assert.equal(removed.index, 1);
  assert.equal(removed.store.current, 'c');
  assert.deepEqual(
    removed.store.items.map((entry) => entry.id),
    ['a', 'c'],
  );
  assert.equal(removeFromStore(store, 'missing').entry, null);
});

test('restoring a deleted collection puts it back at its old place', () => {
  const store = { current: 'a', items: [collection('a', 'A'), collection('c', 'C')] };
  const restored = restoreToStore(store, collection('b', 'B'), 1);
  assert.equal(restored.ok, true);
  assert.deepEqual(
    restored.store.items.map((entry) => entry.id),
    ['a', 'b', 'c'],
  );
  assert.equal(restored.store.current, 'a');
});

test('restoring refuses at the limit instead of evicting another collection', () => {
  const items = Array.from({ length: MAX_COLLECTIONS }, (_, i) => collection(`c${i}`, `C${i}`));
  const restored = restoreToStore({ current: 'c0', items }, collection('old', 'Old'), 0);
  assert.equal(restored.ok, false);
  assert.equal(restored.reason, 'full');
  assert.equal(restored.store.items.length, MAX_COLLECTIONS);
});

test('sameCollection compares names and ordered pins, not save times', () => {
  const a = collection('a', 'Alpha', [pin(0.2), pin(0.3)]);
  const newer = { ...a, savedAt: 500 };
  assert.equal(sameCollection(a, newer), true);
  assert.equal(sameCollection(a, { ...a, name: 'Other' }), false);
  assert.equal(sameCollection(a, { ...a, pins: [pin(0.3), pin(0.2)] }), false);
  assert.equal(sameCollection(a, { ...a, pins: [pin(0.2)] }), false);
});

test('local-only pin fields do not make an imported collection a changed version', () => {
  const original = collection('a', 'Alpha', [pin(0.2)]);
  const local = {
    ...original,
    pins: [{ ...pin(0.2), done: true, personalNote: 'Private beta' }],
  };
  const merged = mergeIntoStore({ current: 'a', items: [original] }, [local]);
  assert.equal(merged.added, 0);
  assert.equal(merged.copied, 0);
  assert.equal(merged.identical, 1);
});

test('importing the same file again adds nothing', () => {
  const store = { current: 'a', items: [collection('a', 'Alpha')] };
  const merged = mergeIntoStore(store, [
    { ...collection('a', 'Alpha'), savedAt: 999 },
    collection('b', 'Beta', [pin(0.3)]),
    { name: 'broken, no id' },
  ]);
  assert.equal(merged.added, 1);
  assert.equal(merged.copied, 0);
  assert.equal(merged.identical, 1);
  assert.equal(merged.skippedInvalid, 1);
  assert.equal(merged.skippedFull, 0);
  assert.equal(merged.store.current, 'a');
  assert.ok(merged.store.items.some((entry) => entry.id === 'b'));
  assert.equal(merged.store.items.find((entry) => entry.id === 'a')?.name, 'Alpha');

  const again = mergeIntoStore(merged.store, [collection('b', 'Beta', [pin(0.3)])]);
  assert.equal(again.added, 0);
  assert.equal(again.identical, 1);
});

test('a changed version under a held id is kept as a copy, not skipped', () => {
  const original = { ...collection('a', 'Sunday', [pin(0.2, 'Old')]), createdAt: 55 };
  const store = { current: 'a', items: [original] };
  const updated = { ...collection('a', 'Sunday', [pin(0.8, 'New')]), createdAt: 55 };
  const merged = mergeIntoStore(store, [updated]);

  assert.equal(merged.added, 0);
  assert.equal(merged.copied, 1);
  const copy = merged.store.items.find((entry) => entry.id !== 'a');
  assert.ok(copy);
  assert.equal(copy.name, 'Sunday (imported)');
  assert.equal(copy.createdAt, 55);
  assert.equal(copy.pins[0]?.caption, 'New');
  assert.equal(copy.importedFrom, 'a');
  assert.match(copy.importedVersion ?? '', /^[0-9a-f]{8}$/);
  assert.notEqual(copy.id, 'a');
  assert.equal(
    merged.store.items.find((entry) => entry.id === 'a')?.pins[0]?.caption,
    'Old',
    'the version already held is untouched',
  );
});

test('re-importing the changed file recognises its own copy', () => {
  const original = collection('a', 'Sunday', [pin(0.2, 'Old')]);
  const updated = collection('a', 'Sunday', [pin(0.8, 'New')]);
  const once = mergeIntoStore({ current: 'a', items: [original] }, [updated]);
  const twice = mergeIntoStore(once.store, [updated]);
  assert.equal(twice.added, 0);
  assert.equal(twice.copied, 0);
  assert.equal(twice.identical, 1);
  assert.equal(twice.store.items.length, 2);

  const third = collection('a', 'Sunday', [pin(0.9, 'Newest')]);
  const more = mergeIntoStore(twice.store, [third]);
  assert.equal(more.copied, 1);
  assert.deepEqual(
    more.store.items.map((entry) => entry.name),
    ['Sunday (imported) 2', 'Sunday (imported)', 'Sunday'],
  );
});

test('a name-only change under a held id is kept, not skipped', () => {
  const store = { current: 'a', items: [collection('a', 'Sunday')] };
  const renamed = collection('a', 'Monday');
  const merged = mergeIntoStore(store, [renamed]);
  assert.equal(merged.added, 0);
  assert.equal(merged.copied, 1);
  assert.equal(merged.identical, 0);
  const copy = merged.store.items.find((entry) => entry.id !== 'a');
  assert.ok(copy);
  assert.equal(copy.name, 'Monday (imported)');
  assert.equal(merged.store.items.find((entry) => entry.id === 'a')?.name, 'Sunday');

  const again = mergeIntoStore(merged.store, [renamed]);
  assert.equal(again.identical, 1);
  assert.equal(again.copied, 0);
  assert.equal(again.store.items.length, 2);
});

test('re-importing a source version still matches its copy after the copy is edited', () => {
  const original = collection('a', 'Sunday', [pin(0.2, 'Old')]);
  const updated = collection('a', 'Sunday', [pin(0.8, 'New')]);
  const once = mergeIntoStore({ current: 'a', items: [original] }, [updated]);
  const editedStore = {
    current: once.store.current,
    items: once.store.items.map((entry) =>
      entry.id === 'a' ? entry : { ...entry, name: 'My Sunday', pins: [pin(0.9, 'Edited locally')] },
    ),
  };
  const again = mergeIntoStore(editedStore, [updated]);
  assert.equal(again.added, 0);
  assert.equal(again.copied, 0);
  assert.equal(again.identical, 1);
  assert.equal(again.store.items.length, 2);
  assert.equal(again.store.items.find((entry) => entry.id !== 'a')?.pins[0]?.caption, 'Edited locally');
});

test('an imported new collection with a taken name is numbered', () => {
  const store = { current: 'a', items: [collection('a', 'Sunday')] };
  const merged = mergeIntoStore(store, [collection('other', 'Sunday', [pin(0.3)])]);
  assert.equal(merged.added, 1);
  assert.equal(merged.store.items.find((entry) => entry.id === 'other')?.name, 'Sunday 2');
});

test('merging at the limit reports what did not fit and keeps every saved collection', () => {
  const items = Array.from({ length: MAX_COLLECTIONS }, (_, i) => collection(`c${i}`, `C${i}`));
  const store = { current: 'c0', items };
  const merged = mergeIntoStore(store, [collection('new1', 'New one'), collection('new2', 'New two')]);
  assert.equal(merged.added, 0);
  assert.equal(merged.skippedFull, 2);
  assert.equal(merged.store.items.length, MAX_COLLECTIONS);
  assert.deepEqual(
    merged.store.items.map((entry) => entry.id),
    items.map((entry) => entry.id),
  );
});

test('a conflicting import at the limit is reported, not forced in', () => {
  const items = Array.from({ length: MAX_COLLECTIONS }, (_, i) => collection(`c${i}`, `C${i}`));
  const merged = mergeIntoStore({ current: 'c0', items }, [collection('c0', 'Changed', [pin(0.9)])]);
  assert.equal(merged.copied, 0);
  assert.equal(merged.skippedFull, 1);
  assert.equal(merged.store.items.length, MAX_COLLECTIONS);
  assert.equal(merged.store.items[0].name, 'C0');
});
