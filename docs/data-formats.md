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
{
  x: 0.5109,
  y: 0.4714,
  colour: 'murple',
  number: '24',
  caption: 'Nice crimp',
  personalNote: 'Try the left heel first',
}
```

| Field | Value |
| --- | --- |
| `x`, `y` | Normalised numbers `0-1` across/down the plan. The URL stores the same values as integers with scale `SCALE = 10000`. |
| `colour` | Circuit id string (below), or `null` for Off-piste. |
| `number` | Digits only, at most 4, or `''` (leading zeros kept). |
| `caption` | Shared description text, at most `MAX_NOTE = 140` characters. The UI calls this **Description**. |
| `personalNote` | Optional local-only personal note, at most `MAX_PERSONAL_NOTE = 1000` characters. Omitted when empty. Never read or written by the URL codec, posters, QR codes or the share card. |
| `done` | Optional local-only boolean; only stored as `true` on saved/exported pins. Never read or written by the URL codec, posters, QR codes or the share card. |

`cleanPins()` (used for saved collections and import files) is defensive: it
takes the first `MAX_PINS` raw array entries, skips non-objects and entries whose
`Number(x)` / `Number(y)` is not finite, clamps coordinates to `0-1`, maps
unknown/empty colours to `null`, strips non-digits and caps the number at 4
characters, caps the caption at 140 characters, normalises a string
`personalNote` with `cleanPersonalNote()` (CRLF/CR to LF, trim, cap at 1000) and
keeps it only when non-empty, and keeps `done: true` only when it is exactly
`true` (any other value is dropped). Area names and marker/bubble
positions are derived or visual only and are never stored.

## URL hash

The link codec in [src/board.mjs](../src/board.mjs) writes one section per circuit, with
the colour named once in the section key:

```text
#u=3xx,3my,o,Nice+crimp&g=2e4,4s8,,The+good+crimp&sel=1
```

Example (from the README):

```text
https://glompho.github.io/pin-share/#u=3xx,3my,o,Nice+crimp&g=2e4,4s8,,The+good+crimp&sel=1
```

### Sections and tuples

- Each section is `<code>=<pin>;<pin>;...`; `&` separates sections and `sel=`. Section keys
  are the circuit codes: `b` blue, `g` green, `p` purple, `r` red, `i` Irn Bru, `m` mint,
  `w` wasp, `u` murple, `y` yellow, and `o` off-piste. Unknown section keys are ignored.
- A section holds pins of that one colour. Sections appear in the order each colour first
  appears in the board; pins keep their relative order inside their section.
- Inside a section each pin is `x,y,number,description`:
  - `x,y` are required base36 integers in decimal `0-10000` (`0`-`7ps`), clamped after
    decoding. Both digits and letters are accepted; negative, fractional, plus-signed and
    whitespace coordinates are rejected.
  - `number` is optional base36 (`o` = 24, up to `7pr` = 9999). A number with leading zeros
    is written as `~` plus its decimal digits (`007` -> `~007`) so the zeros survive; leave
    the field empty when a description follows with no number: `x,y,,description`.
  - `description` (stored in `caption`) is optional, URL-encoded with
    `encodeField()`/`decodeField()`, trimmed and capped at 140 characters. Trailing
    empty fields are omitted, so `x,y` and `x,y,o` are valid bare/number-only pins.
- `MAX_PINS = 40`: `readBoard()` stops after 40 valid pins across all sections.
- `MAX_NOTE = 140`: descriptions are sliced to 140 characters.
- `MAX_PERSONAL_NOTE = 1000`: local personal notes are capped, and never encoded in a link.
- `MAX_HASH = 4000`: `linkIsLong(url)` warns when the final shared URL exceeds
  4000 characters. It is a copy/share warning, not a hard cap on reading a link.
- Coordinates are base36 integers decoded with `parseInt(value, 36)` and divided by `SCALE`
  (`10000`) and clamped to `0-1`. Out-of-range values still parse and clamp; blanks,
  fractions, signs and whitespace do not parse in the section format.
- A tuple with fewer than 2 fields, or invalid coordinates, is skipped. Missing `#`, an
  empty hash, or unrelated hash content yields `[]`.
- Local `done` ticks and personal notes are never part of a link: `boardHash()`
  ignores them and `readBoard()` returns pins without `done` or `personalNote`.
- The description is URL-encoded with `encodeField()` and decoded with `decodeField()`.
  `encodeField(value)` is `encodeURIComponent(String(value))` with `%20` changed
  to `+`; `decodeField(value)` changes `+` back to `%20`, then decodes. A
  malformed escape decodes to `''` rather than throwing.

```js
encodeField('Nice crimp') // 'Nice+crimp'
decodeField('a%20b')      // 'a b'
decodeField('%E0%A4%A')   // ''
```

- Legacy `#pins=x,y,colour,number,description;...` links are still read while the app is in
  development, using decimal coordinates/numbers and the same clamping/cleaning rules;
  unknown legacy colours become `null` (Off-piste). Every new link is written in the
  base36 section format.
- Links in the old `#p=...` shape no longer load: only circuit sections, `sel=`
  and legacy `pins=` are read.
- Empty boards produce no hash from `boardHash()`; writes use `history.replaceState` (with a
  `location.hash` fallback). `boardHash()` groups pins by circuit code in first-appearance
  order and maps the selected index onto that grouped order:

```text
#b=rs,1jk,1;3uw,4mo,2,second&g=2bc,334,,description&o=5eg,668&sel=1
```

### Circuits and Off-piste

Circuit ids travel in saved data and descriptions; link sections use one-letter codes. `COLOURS`
in [src/board.mjs](../src/board.mjs) is ordered:

| id | code | label |
| --- | --- | --- |
| `blue` | `b` | Blue |
| `green` | `g` | Green |
| `purple` | `p` | Purple |
| `red` | `r` | Red |
| `irn-bru` | `i` | Irn Bru |
| `mint` | `m` | Mint |
| `wasp` | `w` | Wasp |
| `murple` | `u` | Murple |
| `yellow` | `y` | Yellow |

`colourFor(id)` matches ids only. No colour is represented as `null` in data and as the
`o` section in links; `OFF_PISTE = 'Off-piste'` is the display label. Description parsing
(`detectColour`, `detectNumber`) happens in the composer and is not part of the stored
format.

### Selection

- `sel=N` is optional and 0-based in the parsed (section-grouped) order.
- `readSelected(hash, count)` returns `null` when `count` is 0; otherwise it
  returns `N` when `0 <= N < count`, and falls back to `0` when `sel` is absent
  or out of range.
- `boardHash(pins, selected)` maps the selected pin from the input order into the
  section-grouped order and omits `sel` when it lands on the first pin (`0`), when the
  selection is `null`/invalid, or when it is out of range. A single-pin board therefore
  never carries `sel`.

## localStorage

All values are strings (JSON for structured data). [src/store.mjs](../src/store.mjs)
uses these keys:

| Key | Value |
| --- | --- |
| `pinboard.collections.v1` | JSON store: `{ "current": id \| null, "items": Collection[] }` |
| `pinboard.saved.v1` | Legacy JSON bare array of collections, migrated once |
| `pinboard.labels.v1` | `'1'` or `'0'` - Places labels, default on (`!== '0'`) |
| `pinboard.snap.v1` | `'1'` or `'0'` - snap to walls, default on (`!== '0'`) |
| `pinboard.card.v1` | `'1'` or `'0'` - card/details open, default on (`!== '0'`) |
| `pinboard.pins.v1` | `'pin'`, `'dot'` or `'tiny'` - pin display mode, default `'pin'` (any other value falls back to `'pin'`) |

Preference keys are read/written with try/catch in [src/runtime.mjs](../src/runtime.mjs);
storage failures are ignored for preferences. A failed collection write is
surfaced in the UI as an unsaved warning.

Page-session UI state is memory-only and never written to `localStorage`: the
active circuit filter and problems-list sort / Hide done controls, the
per-collection share setup memory, and unfinished composer drafts (`savedDrafts`
inside `composer.mjs`). Reloading starts all of them fresh.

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
- A pin may also carry `"personalNote": "..."` for a local personal note (capped
  at 1000 non-empty trimmed characters) and/or `"done": true` for a local done
  tick. Both survive reloads, editing, moving, delete/undo, duplicate and
  export/import in the collection store; they are omitted when empty/false and
  are never used for link identity or merge comparisons (`boardHash` ignores
  them, so differing local fields alone do not make an imported collection count
  as a changed version).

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
- `board` is a copy of the pins on the current board (normalised `0-1` shape),
  `selected` is the current selection index or `null`.
- `prefs` contains `labels` (boolean) and `pinMode` (`'pin'`, `'dot'` or
  `'tiny'`).
- Pins in `collections` and `board` keep their local `personalNote` and
  `"done": true` fields when present; neither is ever added to a shared URL.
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
JSON or an unreadable file reports "Couldn't read that file." A valid file with
nothing to merge or open reports "Nothing to import."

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
  as compatibility surface. Internal code also retains the old "board" naming
  in places such as `boardHash`.
- **Link format is still in development.** New links use one section per circuit;
  legacy `#pins=` links are still read as a convenience and may be removed later.
  The old `#p=...` shape is unsupported and reads as an empty board.
- **Unknown link section codes are ignored**, not preserved: new links only read
  the one-letter codes in `COLOURS` plus `o` (off-piste); `cleanPins()` turns
  unknown saved colour ids into `null` (Off-piste). Adding a circuit means giving
  it a unique single-letter code in `COLOURS`.
- **Invalid entries are reported/skipped**, not repaired into place: invalid URL
  tuples are ignored, invalid saved pins are dropped by `cleanPins()`, and
  collections without an id are counted as `skippedInvalid` on import.
- **Coordinates have two scales:** URL base36 integers `0-7ps` (`0-10000`); storage/export
  normalised `0-1`. `readBoard()` clamps after decoding; `cleanPins()` clamps
  normalised values. Legacy `#pins=` links still use decimal coordinates.
- **`MAX_HASH = 4000` is a share-copy warning**, not a parser limit.
- **Selection omission is deliberate:** `boardHash()` maps the selected pin
  into the section-grouped order and omits `sel=0` (and invalid selections), so
  links open on the first pin unless `&sel=N` is present and valid.

Tests covering these formats: [test/board.test.mjs](../test/board.test.mjs),
[test/store.test.mjs](../test/store.test.mjs),
[test/store-fuzz.test.mjs](../test/store-fuzz.test.mjs),
[test/files.test.mjs](../test/files.test.mjs), and
[test/contracts.test.mjs](../test/contracts.test.mjs).
