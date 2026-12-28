# Works Pins

Pins in the link. A single-file share page for The Climbing Works floor plan: drop one pin
or thirty-four, add problems and numbers, and send the URL.

**Live:** <https://glompho.github.io/pin-share/>

[![CI](https://github.com/glompho/pin-share/actions/workflows/ci.yml/badge.svg)](https://github.com/glompho/pin-share/actions/workflows/ci.yml)

![A plan full of pins](docs/board.png)

## Use it

`index.html` is the whole application. The plan, font and code are inlined, and the pins
live in the URL. Opened from disk it makes no requests at all — no server, no accounts, no
network. On the hosted site a small shell beside it makes the page installable and opens
it offline after the first visit.

1. Tap a spot on the plan to drop a pin (or press **Drop a pin** / **Add pin**).
2. Optionally add a note. Circuit and number sit under it as chips: a circuit named in the
   note or its first number fills them and marks them **note**. Tap a chip to pick another
   colour or type a number yourself.
3. **Add Pin** records it and puts it in the collection's link - including which pin is
   selected. Copy the URL when you want to send it. **Edit** (in the card's **⋯** menu)
   then offers **Update Pin** instead.
4. Tap a pin to select it and use the card's **‹ / ›** to walk the collection; tap the pin
   counter (**1 / 3**) to swap the card for the list and jump between them.

![The composer](docs/composer.png)

- Colours are the Works circuits: Blue, Green, Purple, Red, Irn Bru, Mint, Wasp, Murple
  (purple + mint) and Yellow — or **Off-piste**.
- The area (“Barrel”, “Room of Doom”) is guessed from the nearest label and never stored.
- **Notes lead, details follow.** The note is the first field. The circuit and number found
  in it appear as chips marked **note**; open **Circuit** to choose a different colour or
  **Number** to type one yourself. A choice you make is never overwritten by the note.
- **Circuits flow.** A new pin takes the last pin's colour and its number + 1 — Murple 24 is
  followed by Murple 25 — while a colour or number typed in the note still wins.
- **The page is a drafting sheet.** The plan sits on a dotted survey grid in graphite ink;
  controls are square-cornered stamped notes, labels are technical mono, and safety orange
  marks the action to take. Circuit colours are reserved for the pins.
- **One margin note does the close work.** On a desktop the note at bottom-left changes with
  the job: with nothing selected it names the current collection and offers **Drop a pin** or
  **Add pin**; with a pin selected it shows that pin and its list; while picking it carries
  **Snap** and **Cancel**; while adding, it is the composer. Only one is shown at a
  time, and the plan stays visible behind the composer on a wash of paper.
- **Delete** asks once, then deletes it. **Move** changes only where the pin sits, and
  **Edit** changes its note, circuit and number without moving it — all three live in the
  card's **⋯** menu beside the chevron, so they only cost a click when needed. Deleting
  leaves an **Undo** in the toast; deleting a collection leaves an **Undo** in the sheet.
- **Picking a spot** dims the rest of the plan: existing pins stop taking clicks and hover,
  so the tap for a new pin lands on the plan even next to another pin.
- **Snap** (in the picking bar, on by default) pulls a tap onto the nearest wall, and says so
  in the composer — most spots are problems *on* a wall. Turn it off to mark open floor; the
  choice is remembered. With it off, the tap lands exactly where you pressed. While the
  pointer is held the landing spot previews live: a dot on the wall it will settle on, a
  dashed ring where you pressed, and a hairline between them. Dragging to pan puts the
  preview away. On a device with a cursor the preview also needs no press — it appears as
  soon as picking starts and follows the mouse.
- **Undo / redo** steps back and forward through every change to the collection - a pin added,
  moved or deleted, a collection opened or an import. `Ctrl+Z` undoes and
  `Ctrl+Shift+Z` (or `Ctrl+Y`, `Cmd` on a Mac) redoes; inside a note, `Ctrl+Z` edits the text
  as usual. Opening a different link starts a fresh history. Deleting a collection keeps its
  own **Undo** in the sheet.
- **‹ / ›** in the card steps through the pins and re-centres on each one, and the pin
  counter between them opens the list of every pin.
- **Share & save** — **Share** on a saved collection shares that collection's link
  without switching to it; where there is no share sheet it copies the link and says so in
  the sheet. The **Saved** rail button carries a share mark and is labelled “Saved collections —
  share or manage”; pressing it opens **Share & save**.
- **Install and offline** — on the hosted site the page can be added to a home screen and
  opened like an app. After the first visit it opens without a connection, including a
  collection link that has never been seen before. A new version downloads quietly behind the
  open page and is used on the next launch; nothing reloads while you are placing or
  writing a pin.
- **Collections** — the collection you are on saves as you edit in this browser, so there is
  no separate save step. Each row shows its pin count and the date it was created.
  **Share & save** lists them: the
  current one is marked, tap any other to switch to it, and each row shows **Share**,
  **Rename** (in place) and **Delete** (asks once, then offers Undo) directly when the name
  leaves room; a long name tucks them behind **…**. **New collection** asks for a name, then
  starts an empty one; **Duplicate** copies the current one.
- **Opening a link starts a collection.** A link is somebody else's collection arriving in yours,
  so it becomes its own collection rather than overwriting the one you were on — unless you
  already hold that collection, in which case it opens that one. A reload never duplicates it.
  At 25 collections a link still opens, but its collection is marked unsaved on **Saved**; delete
  a collection and make an edit to save it. Nothing already saved is evicted to make room.
- **A full list refuses rather than replaces.** **New collection**, **Duplicate** and a
  restore that would exceed 25 collections are refused with a message. **Import…** brings in
  what fits and says how many entries were skipped, leaving the file untouched for later.
- **Import keeps both versions of a changed collection.** If an incoming collection has the
  same id as one already here but different pins or name, it arrives as an **… (imported)**
  copy rather than being skipped or overwriting the original. Importing the same file again
  recognises that version and does nothing, even if its imported copy has since been edited.
- **A failed save is visible.** If the browser refuses to write (quota, private mode), the
  **Saved** button carries a warning dot, the toast says **Not saved**, and the sheet explains
  that changes aren't being saved and suggests **Export everything** instead.
- **Tabs do not edit each other's work.** Each tab follows the collection it opened, even if
  another tab switches collections in the shared **Saved** list. If that collection changes
  in another tab while this tab is idle, the collection and link refresh from it and undo history
  starts again. If this tab has the composer open, saving keeps both versions: the other
  tab's change stays put and this edit goes into a **… copy**. A save that fails keeps the
  local edit and its undo on screen. If the collection is deleted in another tab,
  its pins stay on screen, **Saved** is marked, and the next edit stores them as a new
  collection — unless the deletion is undone before that edit, in which case the collection
  reconnects to the restored one.
- **Files** sit together in the sheet: **Import…** brings in everything a file holds
  (collections, and the collection and display settings too if the file carries them), and
  **Export everything** writes all collections plus the current collection and settings in one
  file. Both are plain buttons — no second dialog to answer.
- **Pin size** — one button on the right cycles full pins → numbered dots → tiny numbered
  dots. The choice is remembered. The numbered heads always use the small size.
- **Markers** — each pin's number bubble keeps a remembered spot around its pin.
  Selecting a pin or adding another never shuffles the settled ones; a bubble only
  moves when it would overlap another, and the stem still points at the exact spot.
  Spots are visual only — they aren't stored in the link.
- **Tidy** re-lays the collection's pins if they have drifted. It appears first in the rail
  once two pins are on the plan and only while full pins are showing, so it steps away with
  dots and tiny pins without moving the other tools.
- **Hide Places** hides the area names (it becomes **Show Places**). On a phone the chevron
  tucks the whole card away; an icon at the bottom-left takes its place and brings it back,
  so one of the two is always there. Once away it stays away - picking another pin moves the
  selection, not the card - and so does a tap on the plan itself, which also lets the pin
  go.
- Drag or pinch to pan, scroll to zoom. Arrow keys pan and `+`/`-` zoom when the map has
  focus. The zoom buttons only appear once the plan is zoomed in.

![Dots only](docs/dots.png)

![The problems list in the card](docs/card-list.png)

![Share & save](docs/saved.png)

On a phone the card opens whole at the bottom, the zoom buttons move to the top of the
screen, and the other controls share one row above it. A card that has been tucked away
leaves its icon at the bottom-left. The composer becomes a sheet:

![On a phone](docs/mobile.png)

![The composer on a phone](docs/mobile-composer.png)

## The link

```
https://glompho.github.io/pin-share/#pins=5109,4714,murple,24,Nice+crimp;3100,6200,green,,The+good+crimp&sel=1
```

Pins are semicolon-separated tuples of `x,y,colour,number,note`:

| field | value |
| --- | --- |
| `x,y` | **required.** Integers 0–10000 across/down the plan. |
| `colour` | One of the ids above, or empty for off-piste. |
| `number` | 1–4 digits, or empty. |
| `note` | Percent-encoded (spaces as `+`), up to 140 characters. |

The optional `&sel=N` (0-based) records which pin is selected. It is omitted when the first
pin is selected, so older links still open on the first pin.

Everything after `#` stays in the browser — it is never sent to a server, so it works from
`file://` too. Up to 40 pins; unknown colours and malformed tuples are ignored, coordinates
are clamped, and text is always treated as text. Links in the old `#p=…` shape no longer
load.

## Hosting

`index.html` is a static file: open it, send it, or drop it on GitHub Pages, Netlify,
Cloudflare Pages or any bucket. Served from a folder, the manifest, service worker and
icons beside it make the page installable and offline-capable. Copying `index.html` alone
is still the complete page, just without that shell.

## Working on it

New to the repo? [GUIDE.md](GUIDE.md) maps the code, runtime flows, storage
rules and the UI/test pitfalls worth knowing before changing anything.

```bash
index.html               the built, self-contained page (generated — don't edit)
package.json             npm scripts, Node engine, pinned dev dependencies
package-lock.json        locked dependency tree (CI installs with npm ci)
biome.json               formatter and linter settings
tsconfig.json            strict type checking for the pure modules and their tests
tsconfig.ui.json         DOM-aware type checking for the app modules
src/types.js             shared JSDoc shapes: data, state and DOM element types
src/index.template.html  source: the markup
src/styles/              stylesheet partials: base, card, map, collections, shell (concatenated in order)
src/core.mjs             shared state, DOM refs, plan helpers and aim preview
src/feedback.mjs         toasts, clipboard copy and saved-state warning
src/persistence.mjs      current collection lookup, naming and saving helpers
src/runtime.mjs          view/camera, render, selection, settings, card/delete actions
src/app.js               gesture handlers, event binding and boot (entry)
src/markers.mjs          marker rendering, wall grid and bubble placement
src/history.mjs          undo and redo snapshots
src/collections-ui.mjs   Share & save, collections list, files and sharing
src/composer.mjs         composer, picking mode and pin actions
src/board.mjs            pure link and collection logic: codec, colours, note parsing
src/store.mjs            pure collection store: cleaning, limits, migration, merges
src/geometry.mjs         pure plan geometry: SVG transforms, snapping, bubble layout
src/files.mjs            pure export payload, import parsing and import status text
src/plan-data.mjs        plan size and area table placeholders filled by scripts/build.mjs
src/svg-plan.mjs         reads area labels and map size from map.svg for the build
src/map.svg              the hand-drawn plan
src/icon.svg             source drawing for the home-screen icons
sw.js                    cached app shell (cache name generated from shell contents by build)
manifest.webmanifest     installable app details for the hosted page
icons/                   rendered home-screen PNGs beside the page
test/board.test.mjs      unit tests for src/board.mjs
test/store.test.mjs      unit tests for src/store.mjs
test/geometry.test.mjs   unit tests for src/geometry.mjs
test/svg-plan.test.mjs   unit tests for src/svg-plan.mjs
test/files.test.mjs      unit tests for src/files.mjs
test/store-fuzz.test.mjs seeded property tests for store merging and migration
test/contracts.test.mjs  cross-file guards for DOM ids, CSS tokens, storage keys and limits
test/docs.test.mjs       verifies README/GUIDE links, scripts and repo paths
test/build.test.mjs      unit tests for scripts/build.mjs guards and failure paths
test/build-eol.test.mjs  the build guard across CRLF and LF checkouts, and the shell cache hash
scripts/chrome.mjs       finds or launches Chrome for the browser checks
scripts/render-icons.mjs renders icons/ from src/icon.svg
scripts/checks/          browser harness, result reporter, suites.mjs registry + focused suites
scripts/build.mjs         bundles the modules with esbuild; inlines the page; derives labels and shell cache
scripts/check.mjs         runs the suites in scripts/checks/ (or names passed as arguments)
scripts/check-parallel.mjs runs named suites in parallel isolated Chrome processes
scripts/check-quick.mjs   browser smoke for the inner loop
scripts/check-edge.mjs    edge cases
scripts/check-offline.mjs localhost app-shell checks: manifest, offline launch, update
scripts/check-commits.mjs the committing habits below, as a check
docs/                    screenshots
.github/workflows/ci.yml  CI: fast OS/Node matrix + full browser verify
.gitattributes           keeps committed text LF whatever the platform
.editorconfig            editor defaults matching the Biome style
```

```bash
npm ci
npm run lint           # Biome formatting and lint check
npm run format         # rewrite files with the Biome formatter
npm run check:types    # tsc --noEmit over pure modules, UI modules and tests
npm test               # Node test runner finds test/*.test.mjs
npm run test:coverage  # same, with Node's coverage report and thresholds
npm run build
npm run check:quick    # browser smoke, for iterating
npm run check          # full browser suites in parallel workers
npm run check:edge     # edge cases
npm run check:offline  # hosted-shell checks on localhost
npm run check:build    # fails if index.html or the sw.js cache name is stale
npm run icons          # re-render the home-screen PNGs from src/icon.svg
npm run verify:quick   # unit + build guard + browser smoke
npm run check:commit   # the committing habits below
npm run docs           # regenerate docs/*.png (only when you want to)
npm run verify         # unit + build guard + browser suites + hosted-shell suite
```

`npm run check:quick` and `npm run verify:quick` are the fast inner loop. They
cover the shared link, note-first composer, Share & save and mobile chrome from
`file://` without the full regression matrix; run `npm run verify` before
pushing. The hosted shell is the one part that cannot run from `file://`, so it
has its own localhost suite, `npm run check:offline`. That suite only checks the
manifest, cache, offline launch and update; every app feature still runs from
disk.

The full suite is split into named modules under `scripts/checks/` (links,
composer, markers, collections, files, sync, limits, mobile), registered once in
`scripts/checks/suites.mjs`. They share one browser through
`scripts/checks/harness.mjs`. Each suite resets its own storage, preferences,
viewport and page via `h.begin()`, so any suite can run alone with
`node scripts/check.mjs links` (or several names at once) as well as in the full run.
Add a check to the suite it belongs to; the harness owns page setup, waits,
screenshots and the shared actions, so a suite holds only its checks. Unit tests
for the link codec include seeded random round-trips, so encoding edge cases are
caught without starting a browser.

The browser checks reuse a Chrome already listening on
`http://127.0.0.1:9222` (override with `PIN_SHARE_CDP`); if none is running they
launch Chrome themselves, or use `CHROME_PATH`. The offline suite starts its own
throwaway localhost server so service workers can run and looks for the browser
the same way. They run with `prefers-reduced-motion: reduce` and wait for states
rather than animation delays, so fixed waits are not on the critical path.
Screenshots are opt-in, so a normal test run never dirties `docs/`.

The checks need Node 22.12+ and Chrome/Chromium. CI runs a fast matrix (Node 22
and 24 on Ubuntu and Windows: lint, types, unit tests with the coverage gate,
build guard and commit hygiene) alongside the full `npm run verify` browser
suite on Ubuntu with Node 22, on every push and pull request.

`src/app.js` imports the feature modules (`markers`, `history`,
`collections-ui`, `composer`) and the pure modules (`board`, `store`,
`geometry`, `plan-data`). `scripts/build.mjs` bundles that module graph with esbuild
into one IIFE and inlines it into the page, while unit tests import the pure
modules directly, so the page and the tests exercise the same code. Tests use
Node's built-in runner: `npm test` discovers every `test/*.test.mjs`
automatically, and `npm run test:coverage` adds coverage.

The area names, the map dimensions and the label anchors are generated from
`src/map.svg` at build time, so the drawing is the source of truth: move a
label in the plan and rebuild — nothing to keep in sync by hand.

## Committing

Each feature lands as its own commit, as soon as it works, rather than at the
end of a session. A commit that still needs three more changes to be useful is
hard to review, impossible to bisect and awkward to revert; one that stands on
its own can be all three.

A commit is ready when:

- **The page is rebuilt.** `index.html` is generated, so a commit that changes a
  source without rebuilding ships a page that disagrees with it. `npm run
  check:build` proves both the page and `sw.js`'s cache name are current.
- **Its tests pass.** `npm test` always. While iterating, `npm run check:quick`
  gives fast browser feedback; before pushing a page change, run `npm run verify`
  (or both `npm run check` and `npm run check:edge`). If the browser checks
  cannot run here, say so in the message rather than implying they passed.
- **It does one thing.** Source, its tests, the rebuilt page and the README line
  belong together; two unrelated features do not.

```bash
npm run check:commit       # stale page/shell, scratch or untracked files?
```

Write the subject as an instruction — "Settle a picked spot onto the nearest
wall", not "Settled…" — and use the body for the reason the change exists, since
the diff already shows what it does. When a fix follows a bug worth remembering,
name the cause in the body: the next reader has the symptom, not the history.

### When bundling is right

Splitting is a default, not a rule. Keep a change in one commit when it cannot
work apart — a build guard and the test that guards it, a rename and its call
sites, a fix that is unverifiable without a new check. If a split would leave an
intermediate commit that fails its own tests, do not split it.

When a session grows past one feature, commit the earlier work before starting
the next, while its tests still pass and the page still builds. That ordering is
what makes `git bisect` work later.

### Before pushing

`npm run verify` is the whole suite, and it is the gate: run it, then push. No
need to wait for the remote run — the deploy does not wait for it either, which
is why the local one carries the weight.

## Limits

- Up to 40 pins per link. Long links warn when copied — notes are what stretch them.
- Notes ≤140 characters.
- Up to 25 collections per browser; they live in `localStorage`, on that device only.
  Reaching the limit never removes an existing collection: new work is refused, skipped or
  held as an unsaved link collection until there is room.
- Nothing is uploaded. The link carries the pins; only collections and display
  preferences stay in this browser. Collection names never travel in a link.
