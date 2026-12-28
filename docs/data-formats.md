# Data formats

This is the reference for everything Works Pins persists in the browser or
transmits in a link or export file. The code is the source of truth:
[src/board.mjs](../src/board.mjs) (URL codec and colours), [src/store.mjs](../src/store.mjs)
(collections, limits, migration and merging), [src/files.mjs](../src/files.mjs)
(export/import shapes), [src/core.mjs](../src/core.mjs) (shared state) and
[src/runtime.mjs](../src/runtime.mjs) (display preferences).
Shared JSDoc shapes live in [src/types.js](../src/types.js). See also
[README.md](../README.md) and [GUIDE.md](../GUIDE.md).

## Shared pin shape

Everywhere except the URL, a pin is an object:

```js
{ x: 0.5109, y: 0.4714, colour: 'murple', number: '24', caption: 'Nice crimp' }
```

| Field | Value |
| --- | --- |
| `x`, `y` | Normalised numbers `0–1` across/down the plan. The URL stores the same values as integers with scale `SCALE = 10000`. |
| `colour` | Circuit id string (below), or `null` for Off-piste. |
| `number` | Digits only, at most 4, or `''` (leading zeros kept). |
| `caption` | Note text, at most `MAX_NOTE = 140` characters. |

`cleanPins()` (used for saved collections and import files) is defensive: it
takes the first `MAX_PINS` raw array entries, skips non-objects and entries whose
`Number(x)` / `Number(y)` is not finite, clamps coordinates to `0–1`, maps
unknown/empty colours to `null`, strips non-digits and caps the number at 4
characters, and caps the caption at 140 characters. Area names and marker/bubble
positions are derived or visual only and are never stored.

## URL hash

The link codec in [src/board.mjs](../src/board.mjs) writes:

```text
#pins=x,y,colour,number,note;x,y,colour,number,note&sel=N
```

Example (from the README):

```text
https://glompho.github.io/pin-share/#pins=5109,4714,murple,24,Nice+crimp;3100,6200,green,,The+good+crimp&sel=1
```

### Tuples and limits

- `MAX_PINS = 40`: `readBoard()` accepts at most 40 valid tuples.
- `MAX_NOTE = 140`: notes are decoded, trimmed and sliced to 140 characters.
- `MAX_HASH = 4000`: `linkIsLong(url)` warns when the final shared URL exceeds
  4000 characters. It is a copy/share warning, not a hard cap on reading a link.
- Coordinates are decimal integers (`^-?\d+$`) in `0–10000`, divided by `SCALE`
  (`10000`) and clamped to `0–1`. Out-of-range integers still parse and clamp;
  blanks, fractions, exponents, hex, leading `+` and whitespace do not parse.
- Pin fields are `x,y,colour,number,note`; `colour` and `number` may be empty.
- A tuple with fewer than 2 fields, or non-integer coordinates, is skipped.
  Missing `pins=`, an empty list, or unrelated hash content yields `[]`.
- The note is URL-encoded with `encodeField()` and decoded with `decodeField()`.
  `encodeField(value)` is `encodeURIComponent(String(value))` with `%20` changed
  to `+`; `decodeField(value)` changes `+` back to `%20`, then decodes. A
  malformed escape decodes to `''` rather than throwing.

```js
encodeField('Nice crimp') // 'Nice+crimp'
decodeField('a%20b')      // 'a b'
decodeField('%E0%A4%A')   // ''
```

- Unknown colour ids are dropped to `null` (Off-piste), not rejected. Numbers are
  cleaned to at most 4 digits. Extra tuple fields are ignored.
- Links in the old `#p=...` shape no longer load: only `pins=` and `sel=` are
  read. Empty boards clear the hash; writes use `history.replaceState` (with a
  `location.hash` fallback).
- `boardHash()` emits each pin as
  `Math.round(x * SCALE),Math.round(y * SCALE),colourOrEmpty,number,captionOrEmpty`
  joined by `;`, with the caption encoded only when non-empty.

### Circuits and Off-piste

Circuit ids travel in the URL and are stored as `colour`; labels are display
only. `COLOURS` in [src/board.mjs](../src/board.mjs) is ordered:

| id | label |
| --- | --- |
| `blue` | Blue |
| `green` | Green |
| `purple` | Purple |
| `red` | Red |
| `irn-bru` | Irn Bru |
| `mint` | Mint |
| `wasp` | Wasp |
| `murple` | Murple |
| `yellow` | Yellow |

`colourFor(id)` matches ids only. No colour is represented as `null` in data
and as an empty `colour` field in the URL; `OFF_PISTE = 'Off-piste'` is the
display label. Note parsing (`detectColour`, `detectNumber`) happens in the
composer and is not part of the stored format.

### Selection

- `sel=N` is optional and 0-based.
- `readSelected(hash, count)` returns `null` when `count` is 0; otherwise it
  returns `N` when `0 <= N < count`, and falls back to `0` when `sel` is absent
  or out of range.
- `boardHash()` omits `&sel=` when the selection is the first pin (`0`), is
  empty/`null`, is non-integer, or is out of range. A single-pin board therefore
  never carries `sel`.

## localStorage

All values are strings (JSON for structured data). [src/store.mjs](../src/store.mjs)
uses these keys:

| Key | Value |
| --- | --- |
| `pinboard.collections.v1` | JSON store: `{ "current": id \| null, "items": Collection[] }` |
| `pinboard.saved.v1` | Legacy JSON bare array of collections, migrated once |
| `pinboard.labels.v1` | `'1'` or `'0'` — Places labels, default on (`!== '0'`) |
| `pinboard.snap.v1` | `'1'` or `'0'` — snap to walls, default on (`!== '0'`) |
| `pinboard.card.v1` | `'1'` or `'0'` — card/details open, default on (`!== '0'`) |
| `pinboard.pins.v1` | `'pin'`, `'dot'` or `'tiny'` — pin display mode, default `'pin'` (any other value falls back to `'pin'`) |

Preference keys are read/written with try/catch in [src/runtime.mjs](../src/runtime.mjs);
storage failures are ignored for preferences. A failed collection write is
surfaced in the UI as an unsaved warning.

### Store and collection shape

```json
{
  "current": "a",
  "items": [
    {
      "id": "a",
      "name": "Monday",
      "savedAt": 1760000000000,
      "createdAt": 1759900000000,
      "pins": [
        { "x": 0.5, "y": 0.25, "colour": "blue", "number": "7", "caption": "Crimp" }
      ]
    }
  ]
}
```

`cleanStore()` repairs and caps loaded stores:

- `items` is capped at `MAX_COLLECTIONS = 25`; entries without an `id` (or
  non-objects) are dropped.
- `current` is kept only if it names an existing item; otherwise it falls back
  to the first item's id, or `null` when the list is empty.
- Collection fields are `id` (string), `name` (string, default `'Untitled'`,
  capped at `MAX_NAME = 40`), `savedAt` (number ms, default `0`), `createdAt`
  (number ms, defaults to `savedAt` for records that predate it), and `pins`
  (array, cleaned with `cleanPins`, may be empty).
- Optional fields: `importedFrom` (non-empty string, capped at 80) and
  `importedVersion` (non-empty string, capped at 16). They mark imported copies
  and let a repeat import recognise its own source.

New collections are unshifted to the front with a generated `c...` id, unique
name (a duplicate becomes `Name 2`, etc., capped at 40), and both timestamps set
to now. Saving edits updates `savedAt` and `pins` only in the named collection
and preserves `createdAt` and any import fields. At 25 collections, adding or
restoring refuses (`reason: 'full'`) rather than evicting.

### Legacy `pinboard.saved.v1` migration

If `pinboard.collections.v1` is absent, or its JSON does not contain an `items`
array, `readCollections()` tries `pinboard.saved.v1`:

1. Parse it as a bare array of collections.
2. Clean it via `cleanStore({ items: raw, current: raw[0]?.id })`.
3. Write `pinboard.collections.v1` first.
4. Remove `pinboard.saved.v1` only after that write succeeds.

If the write fails, the old key remains so migration can be retried. Empty,
missing or unreadable legacy data yields `{ current: null, items: [] }`.

## Export/import JSON

`exportPayload()` in [src/files.mjs](../src/files.mjs) builds the file written
by **Export everything**, which downloads a file named pin-share-all.json:

```json
{
  "app": "pin-share",
  "version": 2,
  "collections": [
    {
      "id": "a",
      "name": "Monday",
      "savedAt": 1760000000000,
      "createdAt": 1759900000000,
      "pins": []
    }
  ],
  "current": "a",
  "board": [
    { "x": 0.5, "y": 0.25, "colour": "blue", "number": "7", "caption": "Crimp" }
  ],
  "selected": 0,
  "prefs": { "labels": true, "pinMode": "dot" }
}
```

- `app` is `'pin-share'`, `version` is `EXPORT_VERSION = 2`.
- `collections` is the store's `items`; `current` is the store's current id or
  `null`.
- `board` is a copy of the pins on the current board (normalised `0–1` shape),
  `selected` is the current selection index or `null`.
- `prefs` contains `labels` (boolean) and `pinMode` (`'pin'`, `'dot'` or
  `'tiny'`).
- Exports do not include display preferences from the other keys or any
  derived/visual state.

### Import parsing

`parseImportFile(data)` reads:

- `collections`: array when present; otherwise legacy `sets` array; otherwise
  `[]`. If both exist, `collections` wins.
- Optional `board`: if an array, cleaned with `cleanPins()` (so invalid pins are
  skipped and unknown colours become `null`); otherwise no board.
- Optional `selected`: kept only when it is a number with
  `0 <= selected < pins.length`; otherwise `0`. With no/empty board it is `0`.
- Optional `prefs`: `labels` only if boolean; `pinMode` only if `'pin'`,
  `'dot'` or `'tiny'`; other values are dropped.

The `app` and `version` fields are not required or checked on import. Invalid
JSON or an unreadable file reports “Couldn’t read that file.” A valid file with
nothing to merge or open reports “Nothing to import.”

### Merge, conflicts and idempotency

`mergeIntoStore()` in [src/store.mjs](../src/store.mjs) adds imported
collections without changing `current` or evicting anything:

- **Invalid entry** (not an object, or missing `id`): counted as
  `skippedInvalid` and reported as unreadable entries ignored.
- **Already held, unchanged**: skipped as `identical`. Identity is the same `id`
  and the same cleaned `name` + ordered `pins` (pin order and content matter;
  timestamps do not). This also matches a copy's remembered source version:
  an item whose `importedFrom` equals the incoming source id and whose
  `importedVersion` equals the incoming source fingerprint, or an older copy
  without `importedVersion` whose pins match. The source id is the incoming
  `importedFrom || id`.
- **Changed version under a held id** (including a name-only change): kept as a
  new copy rather than overwriting. The copy gets a new `id`, a name based on
  `${name} (imported)` made unique (`Sunday (imported)`, then `Sunday
  (imported) 2`), the incoming `savedAt`, `createdAt` and `pins`, plus
  `importedFrom` set to the source id and `importedVersion` set to an 8-hex
  FNV-1a fingerprint of `name + boardHash(pins, 0)`. Re-importing the same file
  recognises that fingerprint even if the copy has since been edited locally,
  so repeat imports are idempotent.
- **New id**: added at the front; if its name is already taken it is made unique
  with a numeric suffix, capped at 40 characters.
- **At 25 collections**: counted as `skippedFull` and left out, including a
  conflicting changed version; nothing already saved is removed. The file is
  left untouched so it can be imported again later.

`describeImport()` turns the counts into the status line (`added`, `copied`,
`identical`, `skippedFull`, `skippedInvalid`, plus board notes).

### Import side effects

[src/collections-ui.mjs](../src/collections-ui.mjs) applies a parsed file:

- Collections are merged first.
- If the file's cleaned `board` is non-empty, it is added as a new collection
  named `Imported collection` (uniquified if that name exists), becomes current,
  and opens on screen. At the 25-collection limit that board collection is
  skipped with a note in the status.
- Valid `prefs` are applied: `labels` calls the labels setter and `pinMode` the
  pin-mode setter, which also write their localStorage preference keys.

## Compatibility cautions

- **Do not rename storage keys.** `pinboard.collections.v1` and the preference
  keys are persisted user data. Keep `pinboard.saved.v1` migration working:
  remove the legacy key only after the new store write succeeds.
- **Do not rename the export `board` field** (or drop legacy `sets` input)
  casually; [README.md](../README.md) and [GUIDE.md](../GUIDE.md) call this out
  as compatibility surface. Internal code also retains the old “board” naming
  in places such as `boardHash`.
- **Unknown colours are dropped**, not preserved: both `readBoard()` and
  `cleanPins()` turn unknown/empty colour ids into `null` (Off-piste). Adding a
  circuit means adding it to `COLOURS`; old clients will read it as Off-piste.
- **Invalid entries are reported/skipped**, not repaired into place: invalid URL
  tuples are ignored, invalid saved pins are dropped by `cleanPins()`, and
  collections without an id are counted as `skippedInvalid` on import.
- **Coordinates have two scales:** URL integers `0–10000`; storage/export
  normalised `0–1`. `readBoard()` clamps after division; `cleanPins()` clamps
  normalised values.
- **`MAX_HASH = 4000` is a share-copy warning**, not a parser limit.
- **Selection omission is deliberate:** `sel=0` is never written, so links open
  on the first pin unless `&sel=N` is present and valid. The old `#p=...` shape
  is unsupported and reads as an empty board.

Tests covering these formats: [test/board.test.mjs](../test/board.test.mjs),
[test/store.test.mjs](../test/store.test.mjs),
[test/store-fuzz.test.mjs](../test/store-fuzz.test.mjs),
[test/files.test.mjs](../test/files.test.mjs), and
[test/contracts.test.mjs](../test/contracts.test.mjs).
