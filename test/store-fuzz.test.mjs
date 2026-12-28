import assert from 'node:assert/strict';
import test from 'node:test';

import { COLOURS, MAX_NOTE, MAX_PINS } from '../src/board.mjs';
import {
  cleanCollection,
  cleanStore,
  MAX_COLLECTIONS,
  MAX_NAME,
  mergeIntoStore,
  removeFromStore,
  renameInStore,
  restoreToStore,
  savePinsInStore,
} from '../src/store.mjs';

/**
 * @typedef {import('../src/types.js').Pin} Pin
 * @typedef {import('../src/types.js').Collection} Collection
 * @typedef {import('../src/types.js').Store} Store
 */

/* Deterministic PRNG, same shape as board.test.mjs, so every run explores the
   same stores and failure messages carry the round number. */
/**
 * @param {number} seed
 * @returns {() => number}
 */
const seeded = (seed) => {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/**
 * @template T
 * @param {() => number} random
 * @param {T[]} list
 * @returns {T}
 */
const pick = (random, list) => list[Math.floor(random() * list.length)];

/**
 * @param {() => number} random
 * @returns {Pin}
 */
function randomPin(random) {
  return {
    x: Math.floor(random() * 10001) / 10000,
    y: Math.floor(random() * 10001) / 10000,
    colour: random() < 0.25 ? null : pick(random, COLOURS).id,
    number: pick(random, ['', '0', '7', '24', '007', '9999']),
    caption: pick(random, ['', 'Nice crimp', 'Crimp & 50%', 'x'.repeat(MAX_NOTE)]),
  };
}

/**
 * @param {() => number} random
 * @param {string} id
 * @param {string} name
 * @returns {Collection}
 */
function randomCollection(random, id, name) {
  return {
    id,
    name,
    savedAt: 1000 + Math.floor(random() * 1000),
    createdAt: 500 + Math.floor(random() * 500),
    pins: Array.from({ length: Math.floor(random() * 4) }, () => randomPin(random)),
  };
}

/**
 * @param {() => number} random
 * @param {string} tag
 * @returns {Store}
 */
function randomStore(random, tag) {
  const count = random() < 0.15 ? MAX_COLLECTIONS : Math.floor(random() * (MAX_COLLECTIONS + 1));
  const items = Array.from({ length: count }, (_, index) =>
    randomCollection(random, `${tag}-c${index}`, `${tag} name ${index}`),
  );
  return { current: items.length ? pick(random, items).id : null, items };
}

/** @param {Pin} pin */
function assertValidPin(pin) {
  assert.equal(typeof pin.x, 'number');
  assert.ok(pin.x >= 0 && pin.x <= 1, `x in range: ${pin.x}`);
  assert.equal(typeof pin.y, 'number');
  assert.ok(pin.y >= 0 && pin.y <= 1, `y in range: ${pin.y}`);
  assert.ok(pin.colour === null || COLOURS.some((colour) => colour.id === pin.colour), `known colour: ${pin.colour}`);
  assert.ok(/^\d{0,4}$/.test(pin.number), `digits only: ${pin.number}`);
  assert.ok(typeof pin.caption === 'string' && pin.caption.length <= MAX_NOTE);
}

/** @param {Collection} entry */
function assertValidCollection(entry) {
  assert.equal(typeof entry.id, 'string');
  assert.ok(entry.id.length > 0, 'id is non-empty');
  assert.equal(typeof entry.name, 'string');
  assert.ok(entry.name.length <= MAX_NAME, 'name is capped');
  assert.equal(typeof entry.savedAt, 'number');
  assert.ok(Number.isFinite(entry.savedAt), 'savedAt is finite');
  assert.equal(typeof entry.createdAt, 'number');
  assert.ok(Number.isFinite(entry.createdAt), 'createdAt is finite');
  assert.ok(Array.isArray(entry.pins));
  assert.ok(entry.pins.length <= MAX_PINS, 'pins are capped');
  for (const pin of entry.pins) assertValidPin(pin);
  if ('importedFrom' in entry) {
    assert.ok(typeof entry.importedFrom === 'string' && entry.importedFrom.length <= 80);
    assert.ok(entry.importedFrom.length > 0);
  }
  if ('importedVersion' in entry) {
    assert.ok(typeof entry.importedVersion === 'string' && entry.importedVersion.length <= 16);
    assert.ok(entry.importedVersion.length > 0);
  }
  assert.deepEqual(cleanCollection(entry), entry, 'cleaned collection is a fixed point');
}

test('mergeIntoStore invariants hold over random stores and incoming lists', () => {
  const random = seeded(0x51a7c0de);
  for (let round = 0; round < 100; round += 1) {
    const store = randomStore(random, `s${round}`);
    const existing = store.items;
    /** @type {unknown[]} */
    const incoming = [];
    const count = Math.floor(random() * 20);
    for (let i = 0; i < count; i += 1) {
      const roll = random();
      if (roll < 0.2) {
        incoming.push(pick(random, [null, undefined, 42, 'oops', {}, { name: 'No id' }, { id: '' }, { id: 0 }]));
        continue;
      }
      if (existing.length && roll < 0.55) {
        const base = pick(random, existing);
        if (random() < 0.4) {
          incoming.push({ ...base, savedAt: base.savedAt + 5 });
        } else {
          incoming.push({
            ...base,
            name: random() < 0.5 ? `${base.name} changed` : base.name,
            pins: random() < 0.5 ? [randomPin(random)] : base.pins,
            savedAt: base.savedAt + 10,
            createdAt: base.createdAt,
          });
        }
        continue;
      }
      const id = random() < 0.5 && existing.length ? pick(random, existing).id : `new-${round}-${i}`;
      const name =
        random() < 0.5 ? pick(random, [...existing.map((entry) => entry.name), 'Shared']) : `Fresh ${round} ${i}`;
      incoming.push(randomCollection(random, id, name));
    }

    const before = structuredClone(store);
    const first = mergeIntoStore(store, incoming);
    assert.deepEqual(store, before, `input store untouched round ${round}`);

    assert.equal(
      first.added + first.copied + first.identical + first.skippedFull + first.skippedInvalid,
      incoming.length,
      `every candidate accounted for round ${round}`,
    );
    for (const value of [first.added, first.copied, first.identical, first.skippedFull, first.skippedInvalid]) {
      assert.ok(Number.isInteger(value) && value >= 0, `count is a non-negative integer round ${round}`);
    }

    assert.ok(first.store.items.length <= MAX_COLLECTIONS, `cap respected round ${round}`);
    const ids = first.store.items.map((entry) => entry.id);
    assert.equal(new Set(ids).size, ids.length, `no duplicate ids round ${round}`);
    assert.equal(first.store.current, store.current, `current untouched round ${round}`);
    assert.deepEqual(
      first.store.items.slice(first.store.items.length - store.items.length),
      store.items,
      `existing collections preserved round ${round}`,
    );
    for (const item of first.store.items) assertValidCollection(item);

    const firstBefore = structuredClone(first.store);
    const second = mergeIntoStore(first.store, incoming);
    assert.deepEqual(first.store, firstBefore, `second merge leaves its input untouched round ${round}`);
    assert.equal(second.added, 0, `re-import adds nothing round ${round}`);
    assert.equal(second.skippedInvalid, first.skippedInvalid, `invalid count is stable round ${round}`);
    assert.equal(
      second.added + second.copied + second.identical + second.skippedFull + second.skippedInvalid,
      incoming.length,
      `second merge accounts for every candidate round ${round}`,
    );
    assert.ok(second.store.items.length <= MAX_COLLECTIONS, `second cap respected round ${round}`);
    const secondIds = second.store.items.map((entry) => entry.id);
    assert.equal(new Set(secondIds).size, secondIds.length, `second store has unique ids round ${round}`);
    assert.equal(second.store.current, first.store.current, `second current untouched round ${round}`);
    assert.deepEqual(
      second.store.items.slice(second.store.items.length - first.store.items.length),
      first.store.items,
      `first merge results preserved round ${round}`,
    );
  }
});

test('re-importing the same incoming list is idempotent when names stay put', () => {
  const random = seeded(0x1dee7717);
  for (let round = 0; round < 100; round += 1) {
    const store = randomStore(random, `idem${round}`);
    const existingNames = new Set(store.items.map((entry) => entry.name));
    /** @type {unknown[]} */
    const incoming = [];
    const count = Math.floor(random() * 12);
    for (let i = 0; i < count; i += 1) {
      const roll = random();
      if (roll < 0.15) {
        incoming.push(pick(random, [null, { id: '' }, { name: 'No id' }]));
        continue;
      }
      if (store.items.length && roll < 0.55) {
        const base = pick(random, store.items);
        if (random() < 0.5) {
          incoming.push({ ...structuredClone(base), savedAt: base.savedAt + 7 });
        } else {
          const name = random() < 0.5 ? base.name : `${base.name} rev ${round} ${i}`;
          incoming.push({
            ...base,
            name,
            pins: [randomPin(random)],
            savedAt: base.savedAt + 11,
          });
        }
        continue;
      }
      let name = `Fresh ${round} ${i}`;
      while (existingNames.has(name)) name = `${name}!`;
      existingNames.add(name);
      incoming.push(randomCollection(random, `fresh-${round}-${i}`, name));
    }

    const first = mergeIntoStore(store, incoming);
    const second = mergeIntoStore(first.store, incoming);
    assert.equal(second.added, 0, `added on re-import round ${round}`);
    assert.equal(second.copied, 0, `copied on re-import round ${round}`);
    assert.equal(
      second.identical,
      first.added + first.copied + first.identical,
      `every kept candidate is identical on re-import round ${round}`,
    );
    assert.equal(second.skippedFull, first.skippedFull, `skippedFull stable round ${round}`);
    assert.equal(second.skippedInvalid, first.skippedInvalid, `skippedInvalid stable round ${round}`);
    assert.deepEqual(second.store, first.store, `re-import changes nothing round ${round}`);
  }
});

test('re-importing a numbered new collection is kept as a copy instead of identical', () => {
  const original = {
    id: 'a',
    name: 'Sunday',
    savedAt: 1,
    createdAt: 55,
    pins: [],
  };
  const incoming = { id: 'b', name: 'Sunday', savedAt: 2, createdAt: 66, pins: [] };
  const first = mergeIntoStore({ current: 'a', items: [original] }, [incoming]);
  assert.equal(first.added, 1);
  const added = first.store.items.find((entry) => entry.id === 'b');
  assert.ok(added);
  assert.equal(added.name, 'Sunday 2', 'the incoming name was numbered');
  assert.equal(added.createdAt, 66);

  const second = mergeIntoStore(first.store, [incoming]);
  assert.equal(second.added, 0);
  assert.equal(second.copied, 1);
  assert.equal(second.identical, 0);
  const copy = second.store.items.find((entry) => entry.id !== 'a' && entry.id !== 'b');
  assert.ok(copy);
  assert.equal(copy.importedFrom, 'b');
  assert.equal(copy.createdAt, 66);

  const third = mergeIntoStore(second.store, [incoming]);
  assert.equal(third.added, 0);
  assert.equal(third.copied, 0);
  assert.equal(third.identical, 1);
  assert.equal(third.store.items.length, 3);
});

test('createdAt survives save, rename, remove, restore, clean and merge paths', () => {
  const random = seeded(0xc0ffee);
  for (let round = 0; round < 80; round += 1) {
    const store = randomStore(random, `t${round}`);
    if (store.items.length > MAX_COLLECTIONS - 2) store.items = store.items.slice(0, MAX_COLLECTIONS - 2);
    if (!store.items.length) {
      store.items.push(randomCollection(random, `t${round}-only`, `Only ${round}`));
    }
    store.current = pick(random, store.items).id;
    const target = pick(random, store.items);
    const originalCreatedAt = target.createdAt;
    const before = structuredClone(store);
    const now = 10_000 + round;

    const saved = savePinsInStore(store, target.id, [randomPin(random)], now);
    assert.ok(saved.entry);
    assert.equal(saved.entry.createdAt, originalCreatedAt);
    assert.equal(saved.entry.savedAt, now);
    assert.equal(saved.store.items.find((entry) => entry.id === target.id)?.createdAt, originalCreatedAt);
    assert.deepEqual(store, before, `save leaves input untouched round ${round}`);

    const renamed = renameInStore(saved.store, target.id, `  Renamed ${round}  `);
    assert.ok(renamed.entry);
    assert.equal(renamed.entry.createdAt, originalCreatedAt);
    assert.equal(renamed.entry.name, `Renamed ${round}`);

    const cleaned = cleanStore(renamed.store);
    assert.equal(cleaned.items.find((entry) => entry.id === target.id)?.createdAt, originalCreatedAt);

    const removed = removeFromStore(renamed.store, target.id);
    assert.ok(removed.entry);
    assert.equal(removed.entry.createdAt, originalCreatedAt);

    const restored = restoreToStore(removed.store, removed.entry, removed.index);
    assert.equal(restored.ok, true);
    const restoredEntry = restored.store.items.find((entry) => entry.id === target.id);
    assert.ok(restoredEntry);
    assert.equal(restoredEntry.createdAt, originalCreatedAt);
    assert.deepEqual(restored.store.items, renamed.store.items);

    const freshCreatedAt = 20_000 + round;
    const copyCreatedAt = 30_000 + round;
    const fresh = {
      ...randomCollection(random, `merged-new-${round}`, `Fresh merge ${round}`),
      createdAt: freshCreatedAt,
      savedAt: freshCreatedAt + 1,
    };
    const changed = {
      ...randomCollection(random, target.id, `Changed ${round}`),
      pins: [randomPin(random)],
      createdAt: copyCreatedAt,
      savedAt: copyCreatedAt + 1,
    };
    const merged = mergeIntoStore(restored.store, [fresh, changed]);
    assert.equal(merged.added, 1, `fresh collection added round ${round}`);
    assert.equal(merged.copied, 1, `changed version copied round ${round}`);
    assert.equal(merged.store.items.find((entry) => entry.id === fresh.id)?.createdAt, freshCreatedAt);
    const copy = merged.store.items.find((entry) => entry.id !== target.id && entry.importedFrom === target.id);
    assert.ok(copy);
    assert.equal(copy.createdAt, copyCreatedAt);
    assert.equal(merged.store.items.find((entry) => entry.id === target.id)?.createdAt, originalCreatedAt);
  }

  const legacy = cleanCollection({ id: 'old', name: 'Old', savedAt: 123, pins: [] });
  assert.ok(legacy);
  assert.equal(legacy.createdAt, 123);
  const zeroCreatedAt = cleanCollection({ id: 'zero', name: 'Zero', savedAt: 50, createdAt: 0, pins: [] });
  assert.ok(zeroCreatedAt);
  assert.equal(zeroCreatedAt.createdAt, 50, 'a falsy createdAt falls back to savedAt');
});

/**
 * @param {() => number} random
 * @returns {unknown}
 */
function randomPinCandidate(random) {
  if (random() < 0.15) return pick(random, [null, undefined, 'pin', 7, [], {}]);
  /** @type {Record<string, unknown>} */
  const raw = {};
  if (random() < 0.9) raw.x = pick(random, [0, 0.25, 1, -2, 3, '0.5', 'bad', null, undefined, 1e9]);
  if (random() < 0.9) raw.y = pick(random, [0, 0.5, 1, -1, 2, '0.25', 'nope', null, undefined]);
  if (random() < 0.8) raw.colour = pick(random, [...COLOURS.map((colour) => colour.id), 'unknown', '', null, 42]);
  if (random() < 0.8) raw.number = pick(random, ['', '007', '12345', 42, '1a2b3', null]);
  if (random() < 0.8) raw.caption = pick(random, ['', 'hi', 'y'.repeat(MAX_NOTE + 20), 42, null, undefined]);
  return raw;
}

/**
 * @param {() => number} random
 * @returns {unknown}
 */
function randomPinsCandidate(random) {
  if (random() < 0.1) return pick(random, [null, undefined, 'pins', {}]);
  const length = random() < 0.1 ? MAX_PINS + 5 : Math.floor(random() * 6);
  return Array.from({ length }, () => randomPinCandidate(random));
}

/**
 * @param {() => number} random
 * @param {boolean} validId
 * @returns {unknown}
 */
function randomRawCollection(random, validId) {
  /** @type {Record<string, unknown>} */
  const raw = {
    id: validId
      ? pick(random, [`id-${Math.floor(random() * 1000)}`, 7, 'x'.repeat(12)])
      : pick(random, ['', 0, null, undefined, false]),
    pins: randomPinsCandidate(random),
  };
  if (random() < 0.8) raw.name = pick(random, ['', 'Named', 'x'.repeat(60), 42, null, undefined, '  spaced  ']);
  if (random() < 0.8) raw.savedAt = pick(random, [0, 1, '123', 456.7, -5, null, undefined, 'nope']);
  if (random() < 0.7) raw.createdAt = pick(random, [0, 1, '789', 999.5, -3, null, undefined, 'nope']);
  if (random() < 0.3) raw.importedFrom = pick(random, ['', 'source', 'f'.repeat(100), 42, null]);
  if (random() < 0.3) raw.importedVersion = pick(random, ['', 'v1', 'a'.repeat(30), 42, null]);
  return raw;
}

test('cleanCollection and cleanStore keep valid data, drop garbage and repair current', () => {
  const random = seeded(0xc1ea4);
  for (let round = 0; round < 100; round += 1) {
    const raw = randomRawCollection(random, random() < 0.6);
    const cleaned = cleanCollection(raw);
    if (cleaned) {
      const candidate = /** @type {Record<string, unknown>} */ (raw);
      const savedAt = Number(candidate.savedAt) || 0;
      const createdAt = Number(candidate.createdAt) || savedAt;
      assertValidCollection(cleaned);
      assert.equal(cleaned.savedAt, savedAt, `savedAt round ${round}`);
      assert.equal(cleaned.createdAt, createdAt, `createdAt round ${round}`);
    } else {
      const invalid = !raw || typeof raw !== 'object' || !String(/** @type {Record<string, unknown>} */ (raw).id || '');
      assert.ok(invalid, `only invalid entries clean to null round ${round}`);
    }

    /** @type {unknown[]} */
    const rawItems = Array.from({ length: Math.floor(random() * (MAX_COLLECTIONS + 8)) }, () =>
      randomRawCollection(random, random() < 0.65),
    );
    /** @type {unknown} */
    let rawCurrent;
    const currentMode = Math.floor(random() * 4);
    if (currentMode === 0) {
      rawCurrent = null;
    } else if (currentMode === 1) {
      rawCurrent = 'not-present';
    } else if (currentMode === 2) {
      const first = rawItems[0];
      rawCurrent = first && typeof first === 'object' ? /** @type {Record<string, unknown>} */ (first).id : null;
    } else {
      rawCurrent = 42;
    }

    const storeCleaned = cleanStore({ items: rawItems, current: rawCurrent });
    /** @type {Collection[]} */
    const expectedItems = [];
    for (const candidate of rawItems) {
      const entry = cleanCollection(candidate);
      if (!entry) continue;
      expectedItems.push(entry);
      if (expectedItems.length === MAX_COLLECTIONS) break;
    }
    const wanted = typeof rawCurrent === 'string' ? rawCurrent : null;
    const expectedCurrent =
      wanted && expectedItems.some((entry) => entry.id === wanted) ? wanted : (expectedItems[0]?.id ?? null);
    assert.deepEqual(storeCleaned.items, expectedItems, `items round ${round}`);
    assert.equal(storeCleaned.current, expectedCurrent, `current round ${round}`);
    assert.ok(storeCleaned.items.length <= MAX_COLLECTIONS, `cap round ${round}`);
    for (const item of storeCleaned.items) assertValidCollection(item);
    assert.deepEqual(cleanStore(storeCleaned), storeCleaned, `cleanStore fixed point round ${round}`);
  }

  assert.deepEqual(cleanStore(null), { current: null, items: [] });
  assert.deepEqual(cleanStore('nope'), { current: null, items: [] });
  assert.deepEqual(cleanStore({ current: 'x', items: [] }), { current: null, items: [] });
  const valid = {
    id: 'a',
    name: 'A',
    savedAt: 1,
    createdAt: 1,
    pins: [],
  };
  assert.deepEqual(cleanStore({ current: 42, items: [valid] }), { current: 'a', items: [valid] });
});

test('remove then restore round-trips order, ids and entries within limits', () => {
  const random = seeded(0x5eed1234);
  for (let round = 0; round < 120; round += 1) {
    const store = randomStore(random, `r${round}`);
    if (!store.items.length) continue;
    const before = structuredClone(store);
    const index = Math.floor(random() * store.items.length);
    const target = store.items[index];
    const removed = removeFromStore(store, target.id);
    assert.equal(removed.index, index, `index round ${round}`);
    assert.ok(removed.entry, `entry round ${round}`);
    assert.equal(removed.entry.id, target.id);
    assert.equal(removed.entry.createdAt, target.createdAt);
    assert.deepEqual(removed.entry, target);
    assert.deepEqual(store, before, `remove leaves input untouched round ${round}`);

    const expectedItems = store.items.filter((entry) => entry.id !== target.id);
    assert.deepEqual(removed.store.items, expectedItems, `remaining items round ${round}`);
    const expectedCurrent =
      store.current === target.id ? (expectedItems[index]?.id ?? expectedItems[index - 1]?.id ?? null) : store.current;
    assert.equal(removed.store.current, expectedCurrent, `current after remove round ${round}`);

    const restored = restoreToStore(removed.store, removed.entry, removed.index);
    assert.equal(restored.ok, true, `restore succeeds round ${round}`);
    assert.deepEqual(restored.store.items, before.items, `items round-trip round ${round}`);
    assert.equal(restored.store.current, removed.store.current, `current stays round ${round}`);

    const missing = removeFromStore(store, `missing-${round}`);
    assert.equal(missing.entry, null);
    assert.equal(missing.index, -1);
    assert.equal(missing.store, store);
  }

  const one = {
    id: 'only',
    name: 'Only',
    savedAt: 1,
    createdAt: 2,
    pins: [],
  };
  const removedOnly = removeFromStore({ current: 'only', items: [one] }, 'only');
  assert.ok(removedOnly.entry);
  assert.equal(removedOnly.store.current, null);
  const restoredOnly = restoreToStore(removedOnly.store, removedOnly.entry, removedOnly.index);
  assert.equal(restoredOnly.ok, true);
  assert.deepEqual(restoredOnly.store.items, [one]);
  assert.equal(restoredOnly.store.current, null);
});

test('restoreToStore refuses duplicates and full stores and appends out-of-range positions', () => {
  const a = { id: 'a', name: 'A', savedAt: 1, createdAt: 2, pins: [] };
  const b = { id: 'b', name: 'B', savedAt: 1, createdAt: 3, pins: [] };
  const c = { id: 'c', name: 'C', savedAt: 1, createdAt: 4, pins: [] };
  const store = { current: 'a', items: [a, b] };

  const duplicate = restoreToStore(store, { ...b, name: 'Other' }, 0);
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.reason, 'exists');
  assert.equal(duplicate.store, store);

  const fullItems = Array.from({ length: MAX_COLLECTIONS }, (_, i) => ({
    id: `full-${i}`,
    name: `Full ${i}`,
    savedAt: 1,
    createdAt: 1,
    pins: [],
  }));
  const fullStore = { current: 'full-0', items: fullItems };
  const full = restoreToStore(fullStore, c, 0);
  assert.equal(full.ok, false);
  assert.equal(full.reason, 'full');
  assert.equal(full.store, fullStore);

  const low = restoreToStore(store, c, -1);
  assert.equal(low.ok, true);
  assert.deepEqual(
    low.store.items.map((entry) => entry.id),
    ['a', 'b', 'c'],
  );
  assert.equal(low.store.items[2].createdAt, 4);

  const high = restoreToStore(store, c, 99);
  assert.equal(high.ok, true);
  assert.deepEqual(
    high.store.items.map((entry) => entry.id),
    ['a', 'b', 'c'],
  );
});
