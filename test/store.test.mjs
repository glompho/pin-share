import test from 'node:test';
import assert from 'node:assert/strict';

import {
  COLLECTIONS_KEY,
  LEGACY_SAVED_KEY,
  MAX_COLLECTIONS,
  cleanCollection,
  cleanStore,
  uniqueName,
  writeCollections,
  readCollections,
  addCollectionToStore,
  savePinsInStore,
  renameInStore,
  removeFromStore,
  restoreToStore,
  mergeIntoStore,
  sameCollection,
} from '../src/store.mjs';

const pin = (x = 0.5, caption = '') => ({ x, y: 0.5, colour: 'blue', number: '1', caption });
const collection = (id, name, pins = [pin()]) => ({ id, name, savedAt: 1, pins });

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem(key) { return data.has(key) ? data.get(key) : null; },
    setItem(key, value) { data.set(key, String(value)); },
    removeItem(key) { data.delete(key); },
  };
}

test('cleanCollection keeps the valid fields and caps text and pins', () => {
  const cleaned = cleanCollection({
    id: 7,
    name: 'x'.repeat(60),
    savedAt: '123',
    pins: [{ x: 2, y: -1, colour: 'nope', number: '12345', caption: 'y'.repeat(200) }, { x: 'bad', y: 1 }],
  });
  assert.deepEqual(cleaned, {
    id: '7',
    name: 'x'.repeat(40),
    savedAt: 123,
    pins: [{ x: 1, y: 0, colour: null, number: '1234', caption: 'y'.repeat(140) }],
  });
  assert.equal(cleanCollection(null), null);
  assert.equal(cleanCollection({ name: 'no id' }), null);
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
  const storage = { setItem() { throw new Error('quota'); } };
  assert.equal(writeCollections({ current: null, items: [] }, storage), false);
  assert.equal(writeCollections({ current: null, items: [] }, null), false);
});

test('legacy saved sets migrate once the new value was written', () => {
  const storage = memoryStorage({ [LEGACY_SAVED_KEY]: JSON.stringify([collection('old', 'Old set')]) });
  assert.deepEqual(readCollections(storage).items.map((entry) => entry.name), ['Old set']);
  assert.equal(storage.getItem(LEGACY_SAVED_KEY), null);
  assert.ok(storage.getItem(COLLECTIONS_KEY));

  const failing = memoryStorage({ [LEGACY_SAVED_KEY]: JSON.stringify([collection('old', 'Old set')]) });
  failing.setItem = () => { throw new Error('quota'); };
  assert.equal(readCollections(failing).items[0].name, 'Old set');
  assert.ok(failing.getItem(LEGACY_SAVED_KEY), 'the old copy stays when the new one could not be written');
});

test('adding a collection makes it current on a copy of the store', () => {
  const store = { current: 'a', items: [collection('a', 'Alpha')] };
  const result = addCollectionToStore(store, 'Alpha', [pin(0.2)], { now: 42 });
  assert.equal(result.ok, true);
  assert.equal(store.items.length, 1, 'the input store is untouched');
  assert.equal(result.store.items.length, 2);
  assert.equal(result.store.current, result.entry.id);
  assert.equal(result.entry.name, 'Alpha 2');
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
  assert.deepEqual(result.store.items.map((entry) => entry.id), items.map((entry) => entry.id));
});

test('saving edits the named collection, not whatever is current', () => {
  const store = {
    current: 'b',
    items: [collection('a', 'Alpha', []), collection('b', 'Beta', [])],
  };
  const saved = savePinsInStore(store, 'a', [pin(0.25, 'A')], 99);
  assert.equal(saved.store.current, 'b', 'the current pointer is left alone');
  assert.equal(saved.store.items.find((entry) => entry.id === 'a').pins[0].caption, 'A');
  assert.equal(saved.store.items.find((entry) => entry.id === 'a').savedAt, 99);
  assert.equal(saved.store.items.find((entry) => entry.id === 'b').pins.length, 0);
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
  assert.equal(removed.entry.name, 'B');
  assert.equal(removed.index, 1);
  assert.equal(removed.store.current, 'c');
  assert.deepEqual(removed.store.items.map((entry) => entry.id), ['a', 'c']);
  assert.equal(removeFromStore(store, 'missing').entry, null);
});

test('restoring a deleted collection puts it back at its old place', () => {
  const store = { current: 'a', items: [collection('a', 'A'), collection('c', 'C')] };
  const restored = restoreToStore(store, collection('b', 'B'), 1);
  assert.equal(restored.ok, true);
  assert.deepEqual(restored.store.items.map((entry) => entry.id), ['a', 'b', 'c']);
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

test('merging skips ids already present and leaves the current pointer alone', () => {
  const store = { current: 'a', items: [collection('a', 'Alpha')] };
  const merged = mergeIntoStore(store, [
    collection('a', 'Changed Alpha', [pin(0.7)]),
    collection('b', 'Beta', [pin(0.3)]),
    { name: 'broken, no id' },
  ]);
  assert.equal(merged.added, 1);
  assert.equal(merged.skippedFull, 0);
  assert.equal(merged.store.current, 'a');
  assert.ok(merged.store.items.some((entry) => entry.id === 'b'));
  assert.equal(merged.store.items.find((entry) => entry.id === 'a').name, 'Alpha');
});

test('merging at the limit reports what did not fit and keeps every saved collection', () => {
  const items = Array.from({ length: MAX_COLLECTIONS }, (_, i) => collection(`c${i}`, `C${i}`));
  const store = { current: 'c0', items };
  const merged = mergeIntoStore(store, [collection('new1', 'New one'), collection('new2', 'New two')]);
  assert.equal(merged.added, 0);
  assert.equal(merged.skippedFull, 2);
  assert.equal(merged.store.items.length, MAX_COLLECTIONS);
  assert.deepEqual(merged.store.items.map((entry) => entry.id), items.map((entry) => entry.id));
});
