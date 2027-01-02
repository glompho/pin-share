# Developer tour

Read this first. Works Pins is a single-file floor-plan pin board for The
Climbing Works: pins live in the URL hash, saved collections live in
`localStorage`, and there is no server or account. The built page is
`index.html`; the hosted copy adds an installable offline shell.

**One sentence:** `src/app.js` wire pointer/UI events to feature modules, which
share state, persistence and rendering through `runtime`/`core`, while every
format rule lives in pure, unit-tested modules.

## 10-minute tour

Start at the entry and follow calls inward; there is no framework and no
hidden module graph.

1. **`src/app.js`** - entry: gesture handlers (pan/pinch/wheel/tap), all DOM
   event binding, hook installation and `boot()`. Nothing imports it.
2. **`src/runtime.mjs`** - view/camera, `render()`, selection, display
   settings, card actions and delete. Feature callbacks arrive through
   `installHooks()`.
3. **`src/core.mjs`** - shared `state`, DOM lookup (`$`, `els`), helpers, hash
   I/O, guidance, aim preview. Imports only pure modules.
4. **Feature modules** - `src/markers.mjs` (markers, wall grid, bubbles, Tidy),
   `src/history.mjs` (undo/redo), `src/collections-ui.mjs` (Share & save,
   import/export, cross-tab sync), `src/share-card.mjs` (per-collection share
   card, previews, sharing), `src/poster-ui.mjs` (PNG/SVG export, rasterising
   and sharing files),
   `src/composer.mjs` (composer, picking, move/edit/delete pin actions).
5. **Pure modules** - `src/board.mjs` (link codec, circuits, description parsing,
   problem list ordering), `src/store.mjs` (collection store, limits,
   migration, merges),
   `src/geometry.mjs` (transforms, snapping, bubble layout), `src/files.mjs`
   (export/import JSON), `src/poster.mjs` (poster SVG layout), `src/qr.mjs`
   (local QR code SVG), `src/svg-plan.mjs` (reads `map.svg` at build time),
   `src/plan-data.mjs` (build-filled dimensions/area anchors).

For deeper rules, checklists and pitfalls see [GUIDE.md](../GUIDE.md); all
persisted and URL shapes are in [data-formats.md](data-formats.md).

## Glossary

- **Pin** - one spot on the plan:
  `{ x, y, colour, number, caption, personalNote?, done? }`, with `x`/`y`
  normalised `0-1`. Stored in collections and links; `personalNote` and the
  optional `done` tick are local to a saved collection and never travel in a
  link. Links ignore both.
- **Collection** - a named set of pins saved in this browser. The UI says
  *collection*; internal names such as `board.mjs` and `boardHash` are legacy.
- **Circuit / colour** - one of the Works circuit ids (`blue`, `green`,
  `purple`, `red`, `irn-bru`, `mint`, `wasp`, `murple`, `yellow`) or `null` for
  Off-piste. Display labels are separate from stored ids.
- **Number** - up to four digits on a pin (`''` allowed). A new pin inherits
  the last pin's circuit and number + 1 when the description does not say otherwise.
- **Caption / description** - the shared free-text description (max 140
  characters), called `caption` in data and "Description" in the UI. It travels
  in links and share output; circuit and number can be detected from it, and
  explicit colour or number choices always win.
- **Personal note** - optional local-only free text on a pin (`personalNote`, max
  1000 characters) edited inline in the pin card under **Personal notes**.
  Never in links or share output, but included in exports and backups.
- **Link / hash** - the shareable URL after `#`, shaped
  `#u=x,y,number,description&g=...&sel=N`: one section per circuit code (`b`,`g`,`p`,`r`,
  `i`,`m`,`w`,`u`,`y`, and `o` for off-piste), with base36 coordinates and
  numbers. Never sent to a server.
- **Board note** - the bottom-left margin panel shown when nothing is selected;
  it names the current collection and offers **Drop a pin** / **Add pin**.
- **Pin card** - the card for the selected pin: details, or the list of all
  pins, with **< / >** navigation, a done-tick button, and the **...** menu
  (Delete, Move, Edit). The problems list can sort by **Plan order**, **Circuit,
  number** (Works circuit order, then number, unnumbered last) or **Recently
  added**, and toggle **Hide done** beside the done count; both compose with
  the circuit filter chips and reset when a collection or link loads.
- **Done tick** - local progress on a saved pin: the card header check or the
  checkbox beside a problems-list row toggles `done`, the list always shows the
  count with **Hide done** and **Clear done** when any are done, and done map
  markers show a white ink-outlined tick inside the bubble beneath the number
  (tiny pins grow slightly for it). Ticks never appear in links or share
  output.
- **Composer** - the dialog/sheet where a pin's description, circuit and number are
  entered or edited. Closing with changes keeps a page-session draft (restored
  when reopened, with **Discard draft** or a toast **Discard** to throw away);
  saving clears it and an empty composer closes silently. New-pin drafts follow
  the page across collection switches; edit drafts return to the same pin.
- **Picking** - placement mode: the plan dims, existing pins stop taking
  pointer events, and the next tap chooses a spot. `moving` is picking for the
  selected pin's position only.
- **Snap** - when on (default), a picked spot is pulled onto the nearest wall;
  the composer says so and the preview shows where it will land.
- **Tidy** - re-lays markers/bubbles to settled spots; shown with full pins
  once there are at least two.
- **Saved shell** - the hosted-only extras beside `index.html`: `sw.js`,
  `manifest.webmanifest` and `icons/`. The service worker caches the app shell;
  its cache name is generated by the build.
- **localStorage vs link** - the hash carries the current board between people;
  `localStorage` holds collections and display preferences on one device. A
  link opens as its own collection unless that exact board is already held.

## Module layers

Dependencies point downward; `app.js` is the only composition root. Feature
modules may call sideways into each other (for example `composer` uses
`collections-ui`, `share-card`, `history` and `markers`), but shared layers never import
features.

```text
pure            board.mjs   store.mjs   geometry.mjs   files.mjs   poster.mjs
                svg-plan.mjs  plan-data.mjs
                  ^             ^
shared UI       core.mjs   feedback.mjs   persistence.mjs
                  ^             ^              ^
                runtime.mjs  (markers/history callbacks via installHooks)
                  ^
features        markers.mjs   history.mjs   collections-ui.mjs   share-card.mjs   poster-ui.mjs   composer.mjs
                  ^
entry           app.js  (gestures, bind, boot, installHooks)
```

`runtime.mjs` owns `render()` and the camera but does not import feature
modules: `app.js` calls `installHooks({ renderMarkers, scheduleBubbles,
placeBubbles, resetBubbleStyles, commit, undo })` at boot. `scripts/build.mjs`
bundles this graph with esbuild into the single-file `index.html`.

## Trace: tap the plan to add a pin

1. **Tap** - `onPointerUp`/`handleTap` in `src/app.js` converts the pointer to
   normalised plan coordinates and applies `snappedPoint()` unless move mode is
   active. `openComposer(x, y, null, snapped)` runs for a new pin.
2. **Composer** - `composer.mjs` builds `state.draft` (inheriting circuit and
   next number when appropriate), parses the description with `detectColour` /
   `detectNumber`, and opens the dialog. Selecting chips or typing updates the
   draft and preview marker. Closing with changes saves a page-session draft
   (new-pin drafts are global to the page; edit drafts are keyed to the pin);
   reopening restores it, `Discard draft` clears it, and saving deletes it.
3. **Save** - `submitPin()` calls `commit(label)` from `history.mjs` (snapshot
   for undo), pushes the cleaned pin into `state.pins`, selects it, and calls
   `saveBoardEdit()`.
4. **Hash and storage** - `writeHash()` rewrites the compact `#u=...&g=...` link with
   `history.replaceState`; `saveCurrentCollection()` updates the active
   collection in `localStorage` via the pure helpers in `store.mjs` (or adds a
   new collection for a link-only board). A failed write is surfaced by
   `feedback.mjs`.
5. **Render** - `render()` in `runtime.mjs` refreshes markers (through the
   installed hook), the card, panel visibility and controls; `relayout()` and
   `centreOn()` bring the new pin into view, and a toast confirms it.

Move/edit/delete follow the same spine: `commit()` then mutate then save then
render. Undo/redo restores a snapshot, rewrites the hash and saves again.

## Make your first change

You need Node 22.12+ and Chrome/Chromium (see
[CONTRIBUTING.md](../CONTRIBUTING.md) for setup and the full command list).

```bash
npm ci
npm test                     # fast pure-module tests, no browser
npm run build                # regenerate index.html and the sw.js cache name
npm run check:quick          # browser smoke from file://
```

Pick the module that owns your change. For a pure rule (link codec, store,
geometry, files), edit the module and its `test/*.test.mjs` test first. For a UI
or flow change, edit the owning module, add or update checks in the matching
suite under `scripts/checks/`, and rebuild. Then open the page - `index.html`
directly from disk - and try the flow on desktop width and a phone-sized
viewport.

Before committing, follow [README -> Committing](../README.md#committing) and
[CONTRIBUTING.md](../CONTRIBUTING.md): rebuild the page, run the relevant
tests, keep one feature per commit, and leave generated files in sync. For
link/collection/import compatibility, read
[data-formats.md](data-formats.md) before touching the format.
