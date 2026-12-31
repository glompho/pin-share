import assert from 'node:assert/strict';
import test from 'node:test';
import { describeImport, EXPORT_APP, EXPORT_VERSION, exportPayload, parseImportFile } from '../src/files.mjs';
import { MAX_COLLECTIONS, MAX_NAME } from '../src/store.mjs';

const pin = () => ({ x: 0.5, y: 0.25, colour: 'blue', number: '7', caption: 'Crimp' });
const collection = () => ({
  id: 'a',
  name: 'Monday',
  savedAt: 1,
  createdAt: 2,
  pins: [pin()],
});

test('exportPayload writes the full export shape and copies pins', () => {
  const pins = [pin()];
  const payload = exportPayload({
    store: { current: 'a', items: [collection()] },
    pins,
    selected: 0,
    labels: true,
    pinMode: 'dot',
  });
  assert.deepEqual(payload, {
    app: EXPORT_APP,
    version: EXPORT_VERSION,
    collections: [collection()],
    current: 'a',
    board: [pin()],
    selected: 0,
    prefs: { labels: true, pinMode: 'dot' },
  });
  assert.notEqual(payload.board[0], pins[0], 'board pins are copied for the file');
  assert.equal(payload.collections[0]?.name.slice(0, MAX_NAME).length, 'Monday'.length);
});

test('parseImportFile reads current collections and the legacy sets shape', () => {
  const data = { collections: [{ id: 'a', name: 'A' }], sets: [{ id: 'legacy' }] };
  assert.deepEqual(parseImportFile(data).incoming, [{ id: 'a', name: 'A' }]);
  assert.deepEqual(parseImportFile({ sets: [{ id: 'legacy' }] }).incoming, [{ id: 'legacy' }]);
  assert.deepEqual(parseImportFile(null).incoming, []);
  assert.deepEqual(parseImportFile({ collections: 'nope' }).incoming, []);
});

test('parseImportFile cleans the board and validates the selection', () => {
  const parsed = parseImportFile({
    board: [
      { x: 2, y: -1, colour: 'nope', number: '12345', caption: 'x'.repeat(200) },
      { x: 0.2, y: 0.3, colour: 'mint', number: '07', caption: 'ok' },
    ],
    selected: 1,
  });
  assert.equal(parsed.pins.length, 2);
  assert.deepEqual(parsed.pins[0], { x: 1, y: 0, colour: null, number: '1234', caption: 'x'.repeat(140) });
  assert.equal(parsed.selected, 1);

  assert.equal(parseImportFile({ board: [{ x: 0.2, y: 0.3 }], selected: 5 }).selected, 0);
  assert.equal(parseImportFile({ board: [{ x: 0.2, y: 0.3 }], selected: -1 }).selected, 0);
  assert.equal(parseImportFile({ board: [{ x: 0.2, y: 0.3 }], selected: '1' }).selected, 0);
  assert.deepEqual(parseImportFile({ board: [{ x: 'bad', y: 0.3 }], selected: 0 }).pins, []);
});

test('parseImportFile filters display preferences', () => {
  assert.deepEqual(parseImportFile({ prefs: { labels: false, pinMode: 'tiny' } }).prefs, {
    labels: false,
    pinMode: 'tiny',
  });
  assert.deepEqual(parseImportFile({ prefs: { pinMode: 'separate' } }).prefs, { pinMode: 'separate' });
  assert.deepEqual(parseImportFile({ prefs: { labels: 'no', pinMode: 'huge' } }).prefs, {});
  assert.deepEqual(parseImportFile({ prefs: 'nope' }).prefs, {});
});

test('an exported payload parses back into collections, board and prefs', () => {
  const pins = [pin()];
  const payload = exportPayload({
    store: { current: 'a', items: [collection()] },
    pins,
    selected: 0,
    labels: false,
    pinMode: 'tiny',
  });
  const parsed = parseImportFile(JSON.parse(JSON.stringify(payload)));
  assert.deepEqual(parsed.incoming, [collection()]);
  assert.deepEqual(parsed.pins, pins);
  assert.equal(parsed.selected, 0);
  assert.deepEqual(parsed.prefs, { labels: false, pinMode: 'tiny' });
});

test('exported and imported pins keep local done ticks', () => {
  const ticked = { ...pin(), done: true };
  const payload = exportPayload({
    store: { current: 'a', items: [{ ...collection(), pins: [ticked] }] },
    pins: [ticked],
    selected: 0,
    labels: true,
    pinMode: 'pin',
  });
  assert.deepEqual(payload.board, [ticked]);
  assert.deepEqual(payload.collections[0]?.pins, [ticked]);
  const parsed = parseImportFile(JSON.parse(JSON.stringify(payload)));
  assert.deepEqual(parsed.pins, [ticked]);
  const incoming = /** @type {{ pins?: unknown }} */ (parsed.incoming[0]);
  assert.deepEqual(incoming.pins, [ticked]);
});

test('describeImport reports each merge result and board note consistently', () => {
  const empty = { added: 0, copied: 0, identical: 0, skippedFull: 0, skippedInvalid: 0 };
  assert.equal(describeImport(empty), 'Nothing to import.');
  assert.equal(
    describeImport(empty, { boardNote: ' The file’s collection could not be saved.' }),
    'Nothing was imported. The file’s collection could not be saved.',
  );

  assert.equal(describeImport({ ...empty, added: 1 }), 'Imported 1 collection');
  assert.equal(describeImport({ ...empty, added: 2 }), 'Imported 2 collections');
  assert.equal(describeImport({ ...empty, copied: 1 }), '1 changed version kept as an imported copy');
  assert.equal(describeImport({ ...empty, identical: 1 }), '1 unchanged collection was already here');
  assert.equal(
    describeImport({ ...empty, skippedFull: 1 }),
    `1 skipped because the ${MAX_COLLECTIONS}-collection list is full`,
  );
  assert.equal(describeImport({ ...empty, skippedInvalid: 2 }), '2 unreadable entries were ignored');
  assert.equal(
    describeImport({ ...empty, added: 1, copied: 1, identical: 1 }, { boardOpened: true, boardNote: ' Note.' }),
    'Imported 1 collection; 1 changed version kept as an imported copy; opened its collection; 1 unchanged collection was already here Note.',
  );
});
