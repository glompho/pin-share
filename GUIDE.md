# Guide for the next session

Works Pins is a single-file floor-plan pin board for The Climbing Works. Pins
live in the URL hash, saved collections live in `localStorage`, and there is no
server or account. The hosted copy gains an installable shell (`sw.js`,
`manifest.webmanifest`, `icons/`); opened as a plain file, `index.html` is the
whole app.

Read `AGENTS.md` and `README.md` first. This guide is the map of the code and
the traps that have already cost time. Newcomers can start with
`docs/developer-tour.md`; `CONTRIBUTING.md` has the command and test checklist,
and `docs/data-formats.md` documents links, storage and export shapes.

## Repo map

- `src/index.template.html` — markup. Built placeholders are `<!--MAP-->`,
  `<!--STYLES-->` and `<!--SCRIPT-->`.
- `src/styles/` — five stylesheet partials concatenated in build order:
  `base` (tokens/reset), `card`, `map`, `collections`, `shell`.
- `src/core.mjs` — shared state, DOM refs (`$`/`els`), media queries, plan
  helpers/hash I/O, pointer/cursor state and aim preview. Imports only pure
  modules; every UI module may depend on it.
- `src/inline-rename.mjs` — shared Enter/Escape/blur wiring for inline rename
  fields (board note title and Saved row rename).
- `src/feedback.mjs` — toasts, clipboard copy, the always-present polite live
  region (`announce()`) and the saved-state warning.
- `src/dialog-focus.mjs` — dialog opener tracking (`rememberDialogOpener` /
  `restoreDialogFocus`) and modal Tab containment (`trapDialogTab`).
- `src/persistence.mjs` — current collection lookup, title and store-saving
  helpers shared by history, collections and render.
- `src/runtime.mjs` — view/camera, render orchestration, selection, problems
  list, display settings and card/delete actions. Feature callbacks (markers,
  history undo) are injected through `installHooks()` by `src/app.js`, so this
  module never imports feature modules.
- `src/app.js` — the entry: pointer/tap gesture handlers, event binding, hook
  installation and boot. It imports the feature modules and wires them to the
  runtime; no module imports `src/app.js`.
- `src/markers.mjs` — marker DOM (`buildPin`, `renderMarkers`), cluster pills,
  wall grid, bubble placement and Tidy.
- `src/clusters.mjs` — pure screen-space pin clustering and pill/aria formatting:
  `clusterPins()`, `formatClusterGroups()`, `orderClusterIndices()`,
  `clusterAriaLabel()`. Unit-tested directly.
- `src/history.mjs` — undo/redo snapshots and stack controls.
- `src/collections-ui.mjs` — the Share & save sheet, per-collection share
  card, collection switching, cross-tab sync, import/export, sharing and
  copying.
- `src/poster.mjs` — pure poster SVG builder for the share card (white poster
  with notes plus its footer QR, or map-and-pins only without notes).
  Unit-tested directly.
- `src/qr.mjs` — local QR matrix/SVG helper (bundled `qrcode-generator`, no
  network); used by the Link preview and poster footer. Unit-tested directly.
- `src/poster-ui.mjs` — browser export glue for a collection's PNG/SVG share
  card option: snapshots its board, rasterises a PNG when needed, downloads the
  file or passes it to the native share sheet.
- `src/composer.mjs` — the composer editor, picking flow, pin move/edit/delete
  actions and cursor preview.
- `src/board.mjs` — pure pin/link logic: circuit catalogue, note parsing,
  `readBoard`, `boardHash`, `problemOrder`, limits. Unit-tested directly.
- `src/store.mjs` — pure collection store: cleaning, limits, migration,
  merging and import conflicts. Unit-tested directly.
- `src/geometry.mjs` — pure plan geometry shared by `scripts/build.mjs`, the app and
  the unit tests: SVG transforms, wall snapping, bubble and cluster-pill
  placement, and marker spots.
- `src/files.mjs` — pure JSON export payload, import parsing (current and
  legacy shapes) and import status text; unit-tested.
- `src/plan-data.mjs` — plan dimensions and region polygons. Its two placeholder
  expressions are replaced by `scripts/build.mjs` with values generated from
  `map.svg` and `src/plan-regions.json`.
- `src/plan-regions.json` — sidecar region table: 16 curated climbing regions,
  each with a stable id, name and normalised polygon. One polygon per region,
  non-overlapping and tiling the whole 0..1 plan. Facility labels (`circuits`,
  `far sofas`, `front desk`, `near sofas`, `toilets`) are excluded.
- `src/regions.mjs` — pure region lookup (`pointInPolygon`, `regionAt`) and
  `validateRegions()` for the build; unit-tested, including the checked-in table.
- `src/svg-plan.mjs` — reads `map.svg`'s viewBox and area-label anchors for
  the build; unit-tested with small fixture SVGs.
- `src/map.svg` — source of the plan. `scripts/build.mjs` reads its text labels
  for the label anchors and validates them against the region table, and uses
  `--ink` from the stylesheet so the drawing and chrome stay in step.
- `scripts/build.mjs` — exports `generateSite()` (the pure assemble step) and its CLI
  bundles `src/app.js` and its module imports with esbuild into one IIFE,
  inlines that with the template, styles and map into `index.html`, and derives
  the `sw.js` cache name. **Never edit `index.html` by hand.** Run
  `npm run build` after source changes; never commit a source change without the
  rebuilt page.
- `index.html` — generated single-file page (the only file a recipient needs).
- `sw.js`, `manifest.webmanifest`, `icons/` — hosted install/offline shell.
  `scripts/build.mjs` rewrites `sw.js`'s `CACHE` name from the shell contents.
  `installHostShell()` listens for `controllerchange` only when a controller
  already existed before registering (so first-install claims stay silent), and
  `markUpdateReady()` shows the passive `#collectionsUpdate` line in Share & save.
- `scripts/checks/` — browser suites registered in `suites.mjs` (`links`, `a11y`,
  `composer`, `clusters`, `markers`, `collections`, `files`, `sync`, `limits`, `mobile`);
  `harness.mjs` owns the shared browser/page, waits, screenshots and
  `cardAction`/`rowAction` helpers; `report.mjs` owns PASS/FAIL output.
- `scripts/check.mjs` — runs those suites sequentially; `scripts/check-parallel.mjs` runs them
  in isolated child Chrome processes (`PIN_SHARE_FRESH=1` skips shared CDP, so
  localStorage cannot leak between workers). `scripts/check-quick.mjs` — fast smoke
  loop. `scripts/check-edge.mjs` — edge cases. `scripts/check-offline.mjs` — localhost shell
  checks. `scripts/check-commits.mjs` — stale page/scratch-file check.
- `scripts/serve.mjs` — `npm run dev`: LAN server for phone testing; watches
  `src/`, rebuilds on change, sends `no-store`, and serves a dev `sw.js` stub
  that clears shell caches and unregisters.
- `test/` — Node unit tests for `board.mjs`, `store.mjs`, `geometry.mjs`,
  `svg-plan.mjs`, `files.mjs`, `poster.mjs`, `qr.mjs`, store fuzzing, build failure paths, cross-file
  contracts (ids, CSS tokens, storage keys), docs references and the
  build/shell-cache guard.
- `docs/` — README screenshots generated by `npm run docs`, plus
  `developer-tour.md` (newcomer tour/glossary) and `data-formats.md` (link,
  storage and export reference). Deferred and rejected ideas live in the
  project's Ideas Board.

## Runtime model

State lives in one `state` object in `src/core.mjs`:

- `pins` - `{ x, y, colour, number, caption, done? }[]`, with `x`/`y` normalized
  0-1 on the plan. `done` is local-only and never encoded in links or posters.
- `selected` — index into `pins`, or `null`.
- `addingNext` — a **Next Pin** loop is active, so the picking bar exits with **Done**
  instead of **Cancel**; cleared whenever picking ends.
- `collectionId` — the saved collection this tab is editing (may be `null` for an
  unsaved link follow-up, with `pendingCollectionName` carrying the name).
- `cardView` — `'details'` or `'list'`; `details` remembers whether the card
  was put away.
- `picking` / `moving` / `editingIndex` — picking state. `moving` means the
  tap should relocate the selected pin, not create/move a new one.
- `composing` / `draft` - the composer dialog's state for a new or edited pin.
  Finished-but-unsubmitted composer content is also kept in a page-session
  `savedDrafts` map inside `composer.mjs`; nothing is written to localStorage.
- `pinMode` — `'pin'` (full clustered), `'separate'` (full unclustered), `'dot'`
  (dots clustered) or `'tiny'` (tiny unclustered). Older saved `'pin'`/`'dot'`
  preferences load into their clustered versions.
- `clusterChooser` — pin indices shown in the temporary fallback chooser, or `null`.
- `labels`, `snap`, `zoom`, `tx`, `ty` - view preferences and camera.
- `circuitFilter` — active circuit chip key in the problems list, or `null` for All.
- `problemSort` / `hideDone` — transient problems-list view state: `'plan'`
  (default), `'circuit'` or `'recent'`, and whether done rows are hidden. Like
  `circuitFilter`, reset in `resetLoadedBoardState()` and on `hashchange`; never
  stored in collections or links.

`render()` in `src/runtime.mjs` is the central redraw. It closes an open card menu,
redraws markers, the cluster chooser and the card, decides which single
bottom-left panel is showing (card, board note, cluster chooser or picking bar),
refreshes buttons/titles, draws the circuit
filter chips and done progress when the problems list is open, updates the
document title (collection name, then selected pin or pin count), and updates the mobile chrome
height. Not every change goes through `render()`: `setPinMode`,
`setSnap`, labels, zoom and menu toggles update directly. When adding a new
piece of state, check whether it needs a line in `render()` and in every reset
path (undo, import, collection switch, hash change, composer close).

The URL hash is `#u=x,y,number,note;…&g=…&o=…&sel=N` — one section per
circuit, keyed by its single-letter code, with coordinates and numbers in
base36 (see `board.mjs`).
`writeHash()` uses `history.replaceState`; `hashchange` adopts a pasted link as
a collection of its own. `commit(label)` snapshots `pins` + `selected` before
every board edit for undo/redo; call it before mutating the board, then
`writeHash`/`saveCurrentCollection`.

### Pin actions and picking flows

The card's `⋯` menu (`#cardMenu`) has **Delete**, **Move**, **Edit**:

- **Add pin** — `startPicking()` → `handleTap()` → `openComposer(..., source
  null)` → `submitPin()` pushes a pin, commits and leaves the camera, zoom and
  selection alone. The composer offers **Add** (finish) and **Next Pin**
  (`#nextPinBtn` saves and sets `resumePickingOnClose`, so `resetComposer()` keeps
  picking alive with `addingNext` and the pickbar says **Done**). Number
  defaults come from `suggestedPinNumber()` in `board.mjs`: fresh coloured
  circuits start at 1, numbered last pins continue, unnumbered or already-seen
  circuits stay blank, and Off-piste only continues after a numbered pin.
- **Move** — `startPicking({ moving: true })` → `handleTap()` calls
  `moveSelectedPin(spot)`. It changes only `x`/`y`, keeps every other field,
  saves immediately, recentres and shows a toast. **No composer opens.**
  Picking can be cancelled with Escape or the pickbar's Cancel.
- **Edit** — sets `editingIndex` and calls `openComposer(pin.x, pin.y, pin)`
  directly from the menu. **It does not enter picking mode.** Saving updates
  the details at the same coordinates and commits `edit of ...`.
- **Delete** — `deleteArmed` gives the two-click `Delete?` confirmation, then
  `deleteSelected()` commits `delete of ...` and offers Undo in the toast.

### Composer drafts

`composer.mjs` keeps unfinished composer content in a module-level `savedDrafts`
map for the page session (no storage key). Drafts are keyed `'new'` for an
unfinished new pin (so it follows the page across collection switches) or
`edit:<collectionId>:<pin index>:<source fields>` for an edit (so it returns
only to the same pin). Closing via `closeComposer()` (Close, X, backdrop,
Escape `cancel`, hash change) or a native dialog close saves a dirty draft and
shows **Draft kept - reopen to finish it** with a **Discard** toast action;
empty or unchanged composers leave no draft and no toast. **Discard draft**
(`#discardDraftBtn`, revealed by `syncComposerDraft()` when the current content
differs from the fresh baseline) and the toast action remove the draft without
saving; `submitPin()` deletes the draft before clearing the active context.
`startPicking()` resumes a saved `'new'` draft directly instead of entering
picking mode, and `openComposer()` restores the saved caption, spots, circuit
and number (with `· draft restored` in the eyebrow). Reloading clears all
session drafts.

While picking, existing pins get `pointer-events: none` so a tap lands on the
plan even next to a pin. `startPicking`/`stopPicking` own the pickbar and aim
preview. The menu is anchored **above** the card (`bottom: calc(100% + 6px)`),
not below its header - below runs off the bottom of the viewport. Its caret is
positioned for both desktop and coarse-pointer header spacing (see
`@media (pointer: coarse)` in `src/styles/`).

**Tidy** is a board-level action but only useful with full pins. It is the
first child of `.map-tools` (top of the desktop rail, left of the phone row) so
showing or hiding it extends into open space without moving any other tool.
`syncTidy()` hides it unless `state.pins.length >= 2` and the mode is full pins
(`pin` or `separate`). Call it whenever either input changes.

The pin counter/pin position button toggles the problems list in place of the
pin details; on phones the card has just whole or tucked-away states (no
intermediate peek state). Problems-list rows put a checkbox button before the
open button; `togglePinDone(index)` in `runtime.mjs` toggles the pin's local
`done` flag, saves the collection and redraws without selecting the pin,
writing the hash or committing history. The selected pin's `#pinDoneBtn` in the
card header toggles the same flag (hidden while the list is open). The list's
display rows come from the pure `problemOrder(pins, { circuit, hideDone, sort })`
helper in `board.mjs`, which keeps every row's original `state.pins` index so
selection, ticking and `sel=N` links still act on the true pin; circuit sort
uses `COLOURS` order with Off-piste last, numbered before unnumbered, numeric
then plan order, and recent sort reverses plan order (new pins append). On
phones coarse pointers make the filter chips, sort select, Hide done, Clear
done, row check and open button 44px targets in `shell.css`.
`renderProblemProgress()` always shows the done count with the **Hide done**
toggle (`#hideDoneBtn`, transient `state.hideDone`) and reveals **Clear done**
whenever anything is done;
`clearDonePins()` arms on the first click (`Clear done?`, like Delete) and resets
every tick on the second, disarming after 4 seconds or any `render()`. When the filter
and hide-done leave no rows, `#problemEmpty` explains the empty list without
hiding the controls. The empty board shows one prompt only: the board note
in the bottom-left (the old centered `.plan-hint` was removed intentionally).
Its title is a button that renames the current collection in place (naming a
fresh board creates its collection), and it shows the collection's creation
date from the store plus its saved pin count or **Empty**. Rename fields share
`wireInlineRename` from `src/inline-rename.mjs`. On a board with pins
`#boardHide` tucks the note away through `setDetails(false)`; an empty board
keeps the note because **Drop a pin** is the only way to start. Panel
visibility is centralised in `panelStates()` in `src/runtime.mjs`.

### Collections and storage

Shapes, limits and legacy compatibility are documented in
[docs/data-formats.md](docs/data-formats.md); this section is the working checklist.

`src/store.mjs` is pure and imported by the UI modules; keep its functions pure and
tested in `test/store.test.mjs`. Main keys in `localStorage`:

- `pinboard.collections.v1` — `{ current: id|null, items: entry[] }`.
- `pinboard.saved.v1` — legacy old-saved key, migrated once.
- `pinboard.labels.v1`, `pinboard.snap.v1`, `pinboard.card.v1`,
  `pinboard.pins.v1` — display preferences.

A collection entry has `id`, `name`, `savedAt` (last save), `createdAt`
(creation; legacy records without it fall back to `savedAt`), `pins`, and
optionally `importedFrom`/`importedVersion` for copy tracking. The Share & save
list displays **`createdAt`**, not `savedAt`. `addCollectionToStore` sets both
to `now`; `savePinsInStore` updates `savedAt` and preserves `createdAt`;
copy/import paths preserve `createdAt`. Limits: 100 collections, 40 pins per
link, 40-character collection names, 140-character notes.

Other invariants:

- Tabs follow their own `collectionId`, not the shared `current` pointer.
  Storage events call `syncFromOtherTab()`. `sameBoard` ignores local done ticks
  for link identity; `sameBoardState()` compares full pin data including ticks
  so tick-only saves from another tab refresh too. If the collection changes
  while a composer or picking is open, `remotePending` holds the refresh.
  Saving after a remote change uses `remoteCopyContext()` + `saveBoardEdit()`
  to keep both versions as a `... copy` collection; a failed write shows the
  warning dot and a `Not saved` toast. The warning in Share & save offers
  **Export everything** for full-list/write problems (plus a focus jump to a
  collection to delete for a full list); `#collectionsSaved` shows a quiet live
  saved-ago line, refreshed by a 30s timer while the sheet is open and stopped
  on close.
- `done` lives on each saved pin in `pinboard.collections.v1`: cleanPins keeps
  only `done === true`, edit copies it through the composer, move spreads the
  old pin, and delete/undo, duplicate and JSON export/import carry pins
  naturally. Links, share links, posters, QR codes and Print / PDF ignore it.
  Import merge identity still compares shared pin content with `boardHash`, so
  differing local ticks alone do not create an imported copy.
- Legacy compatibility: old `.sets` import shape still reads; the exported file
  still has a `board` property; legacy `pinboard.saved.v1` migrates once. Do not
  rename storage keys or the export `board` field casually.
- UI copy says **collection**, not board. Internal code/file names (`board.mjs`,
  `boardHash`, `boardNote`, `data.board`) intentionally retain the old name;
  change them only as a deliberate refactor, keeping storage/file compatibility.

### Map and markers

`map.svg` is the source of truth for the plan drawing and label anchors;
`src/plan-regions.json` supplies the polygon regions (validated at build time
against the map's labels, bounds, overlaps and gaps). `scripts/build.mjs`
derives `MAP` and `REGIONS`; update the sidecar table when boundaries move.
`areaNameAt(x, y)` in core is the single lookup from a plan point to a curated
climbing region name: cards, lists, titles, toasts, share text, poster note
lists and snap labels all use it. `buildWalls()` lifts geometry only;
`snappedPoint()` labels the snapped point from `areaNameAt()`, `showAim()`
shows it in `#pickWall` under `#pickText`, and the composer uses the same
region name so live and saved labels agree.

Bubble placement (`placeBubbles`, `bubbleCandidates`, etc.) keeps numbered
heads from overlapping each other or walls and remembers settled spots per pin
object; **Tidy** resets that memory. Pin modes are class switches on `#markers`
(`markers--dots`, `markers--tiny`, `markers--dense`). Full pins use inline spot
transforms; dots/tiny use CSS. The button cycles `pin` → `separate` → `dot` →
`tiny`; Full pins and Dots cluster, Separate and Tiny never do.

Clustering is recomputed by `renderMarkers()` from `clusterPins()` at the
current stage size and zoom. A selected pin is left out so it always breaks out
of its cluster. Clustered pins stay in the DOM with `hidden` so links/counts are
unchanged; each cluster is a `.cluster` pill at the member centroid, grouped by
circuit in Works order with ascending numbers, runs of 3+ compressed (`1–3`),
tag icons for unnumbered pins and a measured `+N` tail beyond 220px. The
accessible label keeps the full list. Circuit filters dim non-matching groups
or the whole pill; done state is not shown. `apply()` schedules
`scheduleClusters()` after zoom settles so clusters split as you zoom in.

In full-pins clustered mode, each `.cluster-wrap` anchors at the cluster
centroid and scales by `--pin-scale` so its children work in screen pixels. At
the end of `placeBubbles()`, `placeClusterPills()` positions each pill with
`choosePillSpot()` in `geometry.mjs` — the same candidate order and
occupied/dot/wall preference as `chooseBubbleSpot` — and draws circuit-coloured
leader lines plus exact-location dots for every member in `.cluster__leaders`.
Dots mode keeps its pills centred with no leaders; Separate and Tiny have no
clusters. Wall placement uses the same `world.wallGrid` and capsule clearance
along the pill.

Tapping a cluster zooms around its member bounds (with a minimum 1.5× step and
max `MAX_ZOOM`) and re-renders markers. If the members would still be closer
than 44px at max zoom, `openClusterChooser()` shows the temporary
`#clusterChooser` card panel in the normal card slot after the zoom settles;
rows use `orderClusterIndices()` and call `selectPin()`, which clears the
chooser. Escape or the close button closes it and focus returns to the plan.
Cluster UI is view-only: nothing is stored in pins, links, collections, posters
or exports (apart from the `pinMode` preference).

### Map done ticks

A done pin gets `.pin__tick` inside `.pin__bubble` in `buildPin()`: two SVG
paths, an ink underlay and a white tick, so the outline matches the number's
white-fill + ink-stroke weight. The number (or tag icon) shifts up with
`.pin.is-done`, and bubble colours stay untouched. Tick size and position are
tuned per mode in `map.css`: 16px on full pins, 13px on mobile full pins
(`shell.css`), 10.4px in Dots, 12.8px in dense boards, and Tiny pins grow from
19.2px to 24px for done with a 7.4px tick. Keep the tag-icon selectors scoped
as `.pin__bubble > svg` so tick SVGs are not resized or hidden with the icon.
Done ticks are UI-only; links, posters and shares never read them.

### Visual system and interaction details

Tokens in `:root` drive the flat white-sheet look (`--paper` is pure white
and the map has no survey-dot background):

- `--font-hand` (Excalifont embedded in `map.svg`), `--font-mono`,
  `--font-sans`.
- Type scale `--text-micro` (9px), `--text-label` (9.5px), `--text-meta`
  (10.5px), `--text-body` (12.5px). Use these instead of one-off label sizes.
- Panel language `--panel-border`, `--panel-padding` (+ phone variants) and
  the now-`none` `--panel-shadow` (+ phone variants). The card, board note and
  picking bar share them; floating panels, sheets and the map stay flat with
  no drop shadow.
- `--rule`, `--radius`, ink/paper/accent tokens and accent-tinted hover/soft
  tokens. Circuit colours are reserved for pins.

Interaction rules that are easy to break:

- A global `button:not(.pin):not(:disabled):active` press nudge exists. Never
  apply a transform to `.pin` — its placement uses `translate(...) scale(...)`.
- Focus rings use accent; primary/orange and dark picking-bar surfaces override
  the focus colour so the ring stays visible.
- Phones get 44px effective touch targets on card header controls, the tools
  row, the toast's Undo action, the picking bar's Snap/Cancel buttons and the
  problems-list filter chips, sort select, Hide done, Clear done and row
  check/open controls through transparent `::before` hit areas or thumb-sized
  boxes, with gaps adjusted so visuals do not grow. Check
  `@media (pointer: coarse)` before adding pseudo-elements to those buttons.
  Phone chrome, the composer, the Share & save sheet and the map's fit/pan
  `insets()` honour `env(safe-area-inset-*)` for landscape notches and home
  bars; the map reads them through the hidden `.safe-area-probe`.
- Animations (`card-in`, `card-swap`, `card-menu-in`, `pin-ring-pulse`) all
  respect the global `prefers-reduced-motion` override. Browser checks run with
  reduced motion and assert state/classes, not timing.
- `state.details` is one collapse preference for both the pin card and the
  collection note (`#boardNote`): with a pin selected it hides that card; with
  nothing selected (and pins present) it hides the note and leaves **Details**
  (`#cardShow`) to reopen whichever card applies. An empty board always shows
  the note because its **Drop a pin** button is the only way to add one.
- Modal `<dialog>`s live in the browser's top layer, above any `z-index`.
  `toast()` mounts the `#toastStack` wrapper inside the open dialog while one is
  showing and returns it to `document.body` on close, so notices are never
  hidden behind the composer or Saved sheet. `#liveStatus` lives inside that
  wrapper (so it stays outside `inert` when a dialog is open), and
  `announce()` sets its text for toasts and picking prompts; `#toast` itself is
  visual only. Dialogs remember their opener with `rememberDialogOpener()`,
  restore it on close through `restoreDialogFocus()` (fallbacks recover a
  re-rendered Saved row or hidden card menu trigger), and keep Tab inside with
  `trapDialogTab()`. Row menu, rename and delete controls move focus to their
  replacement control after each re-render; cancelling picking returns focus to
  its opener. The colour palette is a roving-tabindex radio group with arrow
  keys. Coarse-pointer hit areas for sheet controls live in the
  `@media (pointer: coarse)` block in `shell.css`. A new toast moves a still-visible
  one into the stack beneath it (up to three total) so its Undo action stays
  clickable for the rest of its own timer; `#toast`/`#toastText`/`#toastAction`
  stay on the newest and older entries are `.toast--older` with their own
  buttons. Each toast's clock pauses while keyboard focus is inside it or the
  pointer rests over its rectangle (tracked from `pointermove`, since toasts
  pass pointer events through to the plan) and resumes with the time left.
  If the focused main action is demoted, focus moves to the matching action
  button in the stacked copy before the main slot is rewritten.
- Responsive breakpoints are `max-width: 1200px` (toast placement), `920px`, `600px` and `380px`. Mobile
  tests are strict: card height ≤115px when open, map tools fit one row at
  360px, Details icon sits at the left of the tools row, composer is a bottom sheet but Share &
  save stays a centered card. `--chrome-h` is measured from the visible panel
  and drives map insets/tool positioning.
- Docs screenshots are generated from checks (`npm run docs`); run it when UI
  or visible copy changes and include changed `docs/*.png` in the commit.

## Tests and workflow

Fast loop:

```bash
npm run verify:quick   # unit tests + build guard + browser smoke
```

Full gate before pushing:

```bash
npm run verify         # unit + build guard + main browser suites + edge + offline shell
```

- `npm run build` regenerates `index.html` and the shell cache name in `sw.js`;
  `npm run check:build` proves both are current. Do this before every commit
  that changes source.
- `npm test` runs every `test/*.test.mjs` via Node's test runner with no
  browser; `npm run test:coverage` adds coverage and fails below 95% lines /
  85% branches / 95% functions.
- `npm run check:types` runs strict JSDoc checking over the pure modules and
  tests, then strict DOM-aware checking over the app modules
  (`tsconfig.ui.json`).
- Browser suites run via `scripts/checks/harness.mjs` and each calls
  `h.begin()` at its start, which resets storage, preferences, viewport and the
  page, so any suite can run alone (`node scripts/check.mjs links`) or in any
  order. `npm run check` runs suites in isolated child processes, each with its
  own Chrome; `verify` uses that for the main suites. Add a check to the suite
  that owns the feature rather than a new script.
  They use a Chrome already on `http://127.0.0.1:9222` (`PIN_SHARE_CDP`) or
  launch one (`CHROME_PATH`), emulate reduced motion, and wait on state
  (`waitForSelector`, `idle`, `settle`) — never add fixed sleeps on the normal
  path.
- `cardAction` opens the card menu before clicking a `Delete/Move/Edit` id;
  `rowAction` handles inline-or-`⋯` collection row actions. Keep their
  contracts when editing selectors.
- When changing UI text/behavior, update the assertions in the owning suite:
  menu labels/order (`links.mjs`), Move/Edit flows (`composer.mjs`),
  cluster pills/zoom/chooser (`clusters.mjs`), Delete/marker checks (`markers.mjs`),
  mobile layout/touch (`mobile.mjs`),
  collection sheet (`collections.mjs`), files and poster export (`files.mjs`), cross-tab
  (`sync.mjs`), limits/inheritance (`limits.mjs`), and edge
  (`scripts/check-edge.mjs`).
- `npm run check:commit` checks for a stale page, shell cache, scratch files
  and untracked files. Commit and push policy lives in README → Committing.

### Useful change checklists

- **New pin action/menu item:** template button + `els` entry + `render()`
  hidden state + listener + pick/composer branch + undo label/toast + CSS if
  needed + tests and README.
- **Done-tick changes:** keep ticks on saved pins only; `boardHash`/links,
  posters and share exports must ignore `done`, while edit/move/duplicate,
  export/import and cross-tab sync preserve it. Browser checks live in
  `markers.mjs`, `sync.mjs` and `mobile.mjs`; format details are in
  `docs/data-formats.md`.
- **Composer drafts:** keep drafts in the page-session `savedDrafts` map in
  `composer.mjs`, never in storage or links. Closing a dirty composer saves the
  draft and offers **Discard** in the toast; `Discard draft` removes it,
  `submitPin()` clears it, and empty/unchanged closes stay silent. New-pin
  drafts use key `'new'` so they follow the page across collection switches;
  edit drafts include collection id, pin index and source fields so only the
  same pin restores them. Browser checks live in `composer.mjs`.
- **New persisted field:** add to `cleanCollection` with a migration/fallback,
  set on create, preserve on save/rename/restore/import/copy, use in UI, update
  export naturally via `store.items`, add unit + browser check.
- **Share & save list:** `openCollections()` and `applyImport()` scroll the
  `.collections` list (not the dialog) to bring the `.is-current` row into view.
  While the sheet is open, `renderCollections()` restores the list's `scrollTop`
  after rebuilding rows and keeps the acted-on `openMenuId` / `renameId` /
  `deleteArmedId` row in view, so long lists do not jump to the top. The sheet's
  `cancel` handler calls `dismissRowState()` first: Escape closes a row menu or
  disarms Delete and returns focus to the row control; only the next Escape
  closes the dialog.
- **New panel/button:** reuse panel/type tokens; verify desktop 1440, phone 390
  and 360, coarse-pointer hit area, reduced motion, and docs if visible.
- **Changing words:** grep `src/index.template.html`, `src/app.js`, `sw.js`,
  `README.md` and check assertions for the old wording; remember the product
  word is collection.
- **Share card / poster:** keep `src/poster.mjs` and `src/qr.mjs` pure;
  browser work belongs in `src/poster-ui.mjs`. A collection's Share button opens
  the card with **PNG / SVG / Link** tabs, a **With notes / Without notes**
  toggle and (when several exist) **Include circuits** chips. Every preview,
  link, QR and export uses only the included circuits; at least one stays on,
  and Include all restores them. The card remembers format, notes and circuit
  choices per collection for the current page session. Link previews its URL
  and a local QR code (notes stripped when off), with a dedicated **Copy link**
  action and a clickable QR that downloads the code as an SVG. **Print / PDF**
  puts that poster (respecting notes and circuits) on a hidden A4 portrait
  sheet and opens the print dialog; the print-only CSS lives in `shell.css`.
  Selecting PNG or SVG generates both previews once and shows the chosen one.
  With notes is the poster with a footer QR; without notes is the map and pins
  only, no header/footer/sidebar. The build guard rejects a literal paint URL in
  script sources, so gradient references are assembled without one. Browser
  checks in `files.mjs` cover all four image variants and the native file-share
  path; `collections.mjs` covers the card, previews, link notes toggle and QR.

## What is intentionally current

User-facing behavior and copy are described in README; this guide only keeps
the implementation invariants that are easy to undo by accident:

- Collections display their **creation** date; `savedAt` remains for last save.
- Internal code names (`board.mjs`, `boardHash`, `data.board`) intentionally
  keep the old name for compatibility; UI copy says **collection**.
- The hosted shell cache name (`pinboard-shell-<hash>`) is derived by
  `scripts/build.mjs` from `index.html`, the manifest and the icons; never edit it by
  hand, just rebuild (`check:build` reports a stale `sw.js`).
