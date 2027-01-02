# Works Pins

Pins in the link. A single-file share page for the Climbing Works floor plan: drop one pin
or thirty-four, add problems and numbers, and send the URL.

**Live:** <https://glompho.github.io/pin-share/>

[![CI](https://github.com/glompho/pin-share/actions/workflows/ci.yml/badge.svg)](https://github.com/glompho/pin-share/actions/workflows/ci.yml)

> **Editing the page?** Change files under `src/`, then run `npm run build`. `index.html` and the cache name in `sw.js` are generated - never edit them by hand.

![A plan full of pins](docs/board.png)

## Use it

`index.html` is the whole application. The plan, font and code are inlined, and the pins
live in the URL. Opened from disk it makes no requests at all - no server, no accounts, no
network. On the hosted site a small shell beside it makes the page installable and opens
it offline after the first visit.

1. Tap a spot on the plan to drop a pin (or press **Drop a pin** / **Add pin**).
2. Optionally add a description. Circuit and number sit under it as chips: a circuit named in
   the description or its first number fills them and marks them **description**. Open the
   Circuit chip to pick another colour, or type a number straight into the Number chip.
3. **Add** records it in the collection's link and leaves the board where it is, without
   selecting the new pin. **Next Pin** saves it and goes back to picking for the next
   problem, remembering the circuit and next number; **Done** in the picking bar ends the
   run. Copy the URL when you want to send it. **Edit** (in the card's **...** menu)
   then offers **Update Pin** instead.
4. Tap a pin to select it and use the card's **< / >** to walk the collection; tap the pin
   counter (**1 / 3**) to swap the card for the list and jump between them.

![The composer](docs/composer.png)

- Colours are the Works circuits: Blue, Green, Purple, Red, Irn Bru, Mint, Wasp, Murple
  (purple + mint) and Yellow - or **Off-piste**.
- The area ("Barrel", "Room of Doom") is read from the plan's climbing regions and never
  stored; rooms and facilities are not used as pin areas.
- **Descriptions lead, details follow.** The description is the first field, and it is the
  part that travels in links, QR codes, Share and Print. The circuit and number found in it
  fill their chips and mark them **description**; open **Circuit** to choose a different
  colour, or type in the inline **Number** field. A choice you make is never overwritten by
  the description.
- **Half-written pins are kept as drafts.** Closing the composer with an unfinished pin -
  by **Close**, the X, Escape or the backdrop - keeps its spot, description, circuit and number for
  the current page session and confirms in a toast with **Discard**. Reopening the composer
  restores it: new-pin drafts follow the page across collection switches, and edit drafts
  return to the same pin. **Discard draft** throws it away, saving clears it, and an empty
  composer closes silently. Reloading starts fresh.
- **Circuits flow.** A new pin takes the last pin's colour, and when the last pin has a
  number the next one follows it - Murple 24 is followed by Murple 25 - while a colour or
  number typed in the description still wins. A fresh coloured circuit starts at **1**; Off-piste
  never invents a number, but numbered Off-piste pins keep counting. Leaving a pin blank in
  a circuit that already has pins keeps the next pin blank too.
- **The page is a drafting sheet.** The plan sits on a plain white sheet in graphite ink;
  controls are flat square-cornered notes with no drop shadow, labels are technical mono,
  and safety orange marks the action to take. Circuit colours are reserved for the pins.
- **One margin note does the close work.** On a desktop the note at bottom-left changes with
  the job: with nothing selected it names the current collection, shows the date it was
  made and its pin count (or **Empty**), and offers **Drop a pin** or **Add pin**; click the
  collection name to rename it in place (renames offer **Undo** in the toast), and on a
  board with pins its chevron tucks it behind **Details**. With a pin selected it shows that
  pin and its list; while picking it carries **Snap** and **Cancel** (or **Done** during a
  **Next Pin** run); while adding, it is the composer with **Add** and **Next Pin**. Only
  one is shown at a time, and the plan stays visible behind the composer on a wash of
  paper.
- **Delete** asks once, then deletes it. **Move** changes only where the pin sits, and
  **Edit** changes its description, circuit and number without moving it - all three live in the
  card's **...** menu beside the chevron, so they only cost a click when needed. Deleting
  leaves an **Undo** in the toast; deleting a collection leaves an **Undo** in the sheet.
  When notices overlap they stack beneath the newest one, so an earlier **Undo** stays
  reachable until its own time runs out. A toast's countdown pauses while the pointer
  hovers over it or keyboard focus is inside it, then resumes with the time left; if focus
  is on an **Undo** when a newer toast stacks above, focus moves with it to the stacked copy.
- **Picking a spot** dims the rest of the plan: existing pins stop taking clicks and hover,
  so the tap for a new pin lands on the plan even next to another pin.
- **Snap** (in the picking bar, on by default) pulls a tap onto the nearest wall and names the
  wall in the composer - most spots are problems *on* a wall. The picking prompt itself just
  asks you to tap the plan, with a quiet live **Aiming at ...** wall name beneath it while a
  wall is under the aim (using the plan's climbing regions, not rooms or facilities).
  Turn Snap off to mark open floor; the choice is remembered. With
  it off, the tap lands exactly where you pressed. While the
  pointer is held the landing spot previews live: a dot on the wall it will settle on, a
  dashed ring where you pressed, and a hairline between them. Dragging to pan puts the
  preview away. On a device with a cursor the preview also needs no press - it appears as
  soon as picking starts and follows the mouse.
- **Undo / redo** steps back and forward through every change to the collection - a pin added,
  moved or deleted, a collection opened or an import. `Ctrl+Z` undoes and
  `Ctrl+Shift+Z` (or `Ctrl+Y`, `Cmd` on a Mac) redoes; inside a description, `Ctrl+Z` edits the text
  as usual. Opening a different link starts a fresh history. Deleting a collection keeps its
  own **Undo** in the sheet.
- **< / >** in the card steps through the pins and re-centres on each one, and the pin
  counter between them opens the list of every pin. The browser tab title leads with the
  collection name - its pin count, or the selected pin when there is one - so separate
  collections open in separate tabs stay easy to tell apart.
- **Circuit summary and filter** - the problems list starts with chips counting the pins in
  each circuit, plus **All**. Tap a circuit to show only its pins in the list and dim the
  other pins on the plan; tap another to switch, or tap the active chip / **All** to clear.
- **Sort and hide done** - the problems list has a **Sort** control with **Plan order**
  (default), **Circuit, number** and **Recently added**, plus a **Hide done** toggle beside
  the done count. **Circuit, number** follows the Works circuit order with Off-piste last,
  numbered pins before unnumbered ones and ties in plan order; **Recently added** puts the
  newest pins first. Sorting and hiding only change the displayed rows, so opening or ticking
  a row still acts on its pin, and both compose with the circuit filter chips. They are
  view choices for the current session and reset when another collection or link loads.
- **Done ticks** - mark a pin done from the circle-check in the pin card, or from the tick
  at the left of its row in the problems list. A done row keeps its place with a filled tick
  and a quieter title; ticking a row does not open the pin. On the plan, done pins show a
  white tick with an ink outline inside the bubble beneath the number, and tiny pins grow
  slightly for done so it still fits. The problems list always shows the done count with
  **Hide done** beside it, and **Clear done** whenever anything is done to reset the
  collection; it asks once (**Clear done?**) before clearing every tick. Ticks save with
  the collection in this browser and survive reloads, editing,
  moving, deleting/undo and duplicating, but stay out of links, QR codes, Share and Print /
  PDF. Ticking is not an undo step.
- **Personal notes** - the pin card has a **Personal notes** section under the shared
  **Description**, marked **Local only**. **Add personal note** or **Edit note** turns the
  section into an inline textarea that saves as you type (and immediately when it loses
  focus, another pin is selected or the card closes). **Escape** cancels the edit and
  restores the text from when it started; **Ctrl / Cmd + Enter** finishes it. Clearing the
  text and leaving the field removes the note. Notes are capped at 1000 characters and stay
  with the collection in this browser: they survive reloads, editing, moving,
  deleting/undo and duplicating, and are included in **Export everything** and import, but
  never travel in links, QR codes, Share or Print / PDF. A small note glyph marks pins that
  have one in the problems list. Editing a personal note is not an undo step.
- **Share & save** - **Share** on a saved collection opens its share card. Pick **PNG**,
  **SVG** or **Link**, then **Include descriptions** or **Leave out**. Link previews the URL
  in the card with a scannable QR code - with descriptions or with the descriptions left out - and shares
  it without switching to that collection; where there is no share sheet it copies the link
  and confirms it in a toast. With multiple circuits, **Include circuits** chips toggle which
  circuits are included in the link and images; at least one stays included. An active
  problems-list circuit filter pre-selects that circuit when Share opens, and each collection
  remembers its last format, description choice and circuit selection while the page stays open.
  On the Link tab, **Copy link** copies the previewed URL beside **Share link**, and clicking
  the QR code downloads it as its own SVG. **Print / PDF** puts the current poster (with or
  without descriptions and only the included circuits) on an A4 portrait page and opens the print
  dialog, ready to print or save as a PDF. The Link preview
  shows the link length and warns there if it is over the 4000-character limit. PNG and SVG
  show a preview as soon as an image format is chosen:
  with descriptions is a clean white poster with the plan, pins, numbers, collection name and date,
  a numbered list of every pin's circuit, number, area and description, and a small **Scan to open**
  QR in the footer; without descriptions is just the plan and pins, with no header, footer or
  sidebar. The preview shows the approximate file size of each
  image format so the SVG's much smaller size is clear. Files go to the phone's share sheet
  when the browser can share files, otherwise they download. The card follows the current
  Places and pin size choices. The **Saved** rail button carries a share mark and is labelled
  "Saved collections - share or manage"; pressing it opens **Share & save**. Dates from
  another year include the year, and hovering a date shows the full date.
- **About** - **About Works Pins** at the foot of Share & save swaps the sheet for a short
  about card: what the app is, that nothing is uploaded, that collections stay in this
  browser, how to share or print, and that it is an unofficial project not affiliated
  with the Climbing Works. **Back** or Escape returns to Share & save with the list where
  it was; X or the backdrop closes the sheet.
- **Keyboard and screen readers** - every control has a name and a visible focus ring,
  sheets keep Tab inside them and return focus to the control that opened them (even when a
  Saved row is redrawn while Share is open), picking prompts and toasts are announced
  politely, the circuit palette works as an arrow-key radio group, and reduced-motion
  settings remove camera travel and interface animations. On phones controls have at least a
  44px touch target.
- **Install and offline** - on the hosted site the page can be added to a home screen and
  opened like an app. After the first visit it opens without a connection, including a
  collection link that has never been seen before. A new version downloads quietly behind the
  open page and is used on the next launch; nothing reloads while you are placing or
  writing a pin. Once it is ready, **Share & save** shows a quiet line saying it will load
  next time the app opens; first visits show nothing.
- **Collections** - the collection you are on saves as you edit in this browser, so there is
  no separate save step. Each row shows its pin count and the date it was created.
  **Share & save** lists them: the
  current one is marked and scrolled into view when the sheet opens, the list keeps its
  scroll place while a row's menu opens, delete is armed or rename starts, tap any other to switch to it, and each row shows **Share**,
  **Rename** (in place) and **Delete** (asks once, then offers Undo) directly when the name
  leaves room; a long name tucks them behind **...**. **Escape** backs out of an open row
  menu or an armed Delete before it closes the sheet. **New collection** asks for a name, then
  starts an empty one; **Duplicate** copies the current one.
- **Opening a link starts a collection.** A link is somebody else's collection arriving in yours,
  so it becomes its own collection rather than overwriting the one you were on - unless you
  already hold that collection, in which case it opens that one. A reload never duplicates it.
  At 100 collections a link still opens, but its collection is marked unsaved on **Saved**;
  the warning offers **Export everything** and points to a collection to delete. Delete one and
  make an edit to save it. Nothing already saved is evicted to make room.
- **A full list refuses rather than replaces.** **New collection**, **Duplicate** and a
  restore that would exceed 100 collections are refused with a message. **Import...** brings in
  what fits and says how many entries were skipped, leaving the file untouched for later.
- **Import keeps both versions of a changed collection.** If an incoming collection has the
  same id as one already here but different pins or name, it arrives as an **... (imported)**
  copy rather than being skipped or overwriting the original. Importing the same file again
  recognises that version and does nothing, even if its imported copy has since been edited.
- **A failed save is visible.** If the browser refuses to write (quota, private mode), the
  **Saved** button carries a warning dot, the toast says **Not saved**, and the sheet explains
  that changes aren't being saved and offers **Export everything** instead.
- **Saved status.** Share & save shows a quiet line for the current collection, such as
  **Saved just now** or **Saved 5 minutes ago**, refreshed while the sheet stays open; an
  unsaved collection or a problem replaces it with the matching unsaved/warning state.
- **Tabs do not edit each other's work.** Each tab follows the collection it opened, even if
  another tab switches collections in the shared **Saved** list. If that collection changes
  in another tab while this tab is idle, the collection and link refresh from it and undo history
  starts again. If this tab has the composer open, saving keeps both versions: the other
  tab's change stays put and this edit goes into a **... copy**. A save that fails keeps the
  local edit and its undo on screen. If the collection is deleted in another tab,
  its pins stay on screen, **Saved** is marked, and the next edit stores them as a new
  collection - unless the deletion is undone before that edit, in which case the collection
  reconnects to the restored one.
- **Files** sit together in the sheet: **Import...** brings in everything a file holds
  (collections, and the collection and display settings too if the file carries them), and
  **Export everything** writes all collections plus the current collection and settings in one
  file. Both are plain buttons - no second dialog to answer.
- **Pin size** - one button on the right cycles full pins -> numbered dots -> tiny numbered
  dots. The choice is remembered. The numbered heads always use the small size.
- **Markers** - each pin's number bubble keeps a remembered spot around its pin.
  Selecting a pin or adding another never shuffles the settled ones; a bubble only
  moves when it would overlap another, and the stem still points at the exact spot.
  Spots are visual only - they aren't stored in the link.
- **Tidy** re-lays the collection's pins if they have drifted. It appears first in the rail
  once two pins are on the plan and only while full pins are showing, so it steps away with
  dots and tiny pins without moving the other tools.
- **Hide Places** hides the area names (it becomes **Show Places**). On a phone the chevron
  tucks the whole card away; a **Details** icon joins the controls row to bring it back, so
  one of the two is always there. Once away it stays away - picking another pin moves the
  selection, not the card - and so does a tap on the plan itself, which also lets the pin
  go. With nothing selected, the same choice collapses the collection card too; **Details**
  then reopens that instead.
- Drag or pinch to pan, scroll to zoom. Arrow keys pan and `+`/`-` zoom when the map has
  focus. The zoom buttons only appear once the plan is zoomed in.

![Dots only](docs/dots.png)

![The problems list in the card](docs/card-list.png)

![Share & save](docs/saved.png)

![About Works Pins](docs/about.png)

![Share options](docs/share.png)

On a phone the card opens whole at the bottom, the zoom buttons move to the top of the
screen, and the other controls share one row above it. A card that has been tucked away
leaves its Details icon at the left edge of that row while the other controls stay on the
right, wrapping only if the row runs out of space. Toasts sit
at the top so they never cover the
controls, and stay above open sheets; on narrow desktop windows they also move to
the top to clear the card, and long notices wrap. The fitted plan, panels, the composer
and the sheets keep clear of notches and the home bar. The composer becomes a sheet:

![On a phone](docs/mobile.png)

![The composer on a phone](docs/mobile-composer.png)

## The link

```
https://glompho.github.io/pin-share/#u=3xx,3my,o,Nice+crimp&g=2e4,4s8,,The+good+crimp&sel=1
```

The link keeps one section per circuit, so the colour is written once per circuit. Section
keys are a single letter: `b` blue, `g` green, `p` purple, `r` red, `i` Irn Bru, `m` mint,
`w` wasp, `u` murple, `y` yellow, and `o` off-piste. Sections appear in the order each
circuit first appears, and pins keep their order inside their section.

Inside a section, each pin is `x,y,number,description`:

| field | value |
| --- | --- |
| `x,y` | **required.** Base36 integers `0`-`7ps` (0-10000) across/down the plan. |
| `number` | Base36 (e.g. `o` = 24); leading zeros sit behind `~` (`~007`), or empty. |
| `description` | Percent-encoded (spaces as `+`), up to 140 characters, or empty. |

Trailing empty fields are omitted, so `3xx,3my` is a bare pin, `3xx,3my,o` has a number
only, and `2e4,4s8,,The+good+crimp` has a description but no number. The optional `&sel=N`
(0-based, in the section-ordered list) records which pin is selected. It is omitted when the
first pin is selected, so older selections open on the first pin.

The full reference for the link, localStorage and export JSON lives in [docs/data-formats.md](docs/data-formats.md).

Everything after `#` stays in the browser - it is never sent to a server, so it works from
`file://` too. Up to 40 pins; unknown sections and malformed tuples are ignored, coordinates
are clamped, and text is always treated as text. Legacy `#pins=x,y,colour,number,description;...`
links are still read while the app is in development; every new link uses the shorter
per-circuit format. Links in the old `#p=...` shape no longer load.

## Hosting

`index.html` is a static file: open it, send it, or drop it on GitHub Pages, Netlify,
Cloudflare Pages or any bucket. Served from a folder, the manifest, service worker and
icons beside it make the page installable and offline-capable. Copying `index.html` alone
is still the complete page, just without that shell.

## Working on it

New to the code? Start with the [developer tour](docs/developer-tour.md), then
[CONTRIBUTING.md](CONTRIBUTING.md) for commands and tests, [GUIDE.md](GUIDE.md)
for the code map and traps, and [docs/data-formats.md](docs/data-formats.md) for
the link, storage and export shapes. Deferred and rejected ideas are tracked in
the project's Ideas Board.

`index.html` and the `CACHE` line in `sw.js` are generated by `npm run build`.
Never edit them by hand; change files under `src/` and rebuild. Interface copy
lives in `src/copy/en.json`.

```bash
npm ci
npm test               # serverless Node unit tests
npm run check:quick    # fast browser smoke from file://
npm run build          # update index.html and the sw.js cache name
npm run dev            # serve on your LAN for testing on a phone
npm run verify         # full local gate
```

To test local changes on a phone before deploying, run `npm run dev` and open the printed
`http://<LAN-IP>:4173/` address on a phone on the same Wi-Fi. It rebuilds when files
under `src/` change; refresh the phone to see the new page. Caching and the service
worker are disabled there so the phone never serves a stale version.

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

Write the subject as an instruction - "Settle a picked spot onto the nearest
wall", not "Settled..." - and use the body for the reason the change exists, since
the diff already shows what it does. When a fix follows a bug worth remembering,
name the cause in the body: the next reader has the symptom, not the history.

### When bundling is right

Splitting is a default, not a rule. Keep a change in one commit when it cannot
work apart - a build guard and the test that guards it, a rename and its call
sites, a fix that is unverifiable without a new check. If a split would leave an
intermediate commit that fails its own tests, do not split it.

When a session grows past one feature, commit the earlier work before starting
the next, while its tests still pass and the page still builds. That ordering is
what makes `git bisect` work later.

### Before pushing

`npm run verify` is the whole suite, and it is the gate: run it, then push. No
need to wait for the remote run - the deploy does not wait for it either, which
is why the local one carries the weight.

## Limits

- Up to 40 pins per link. Long links warn when copied - descriptions are what stretch them.
- Descriptions <=140 characters.
- Personal notes <=1000 characters, saved only in this browser.
- Up to 100 collections per browser; they live in `localStorage`, on that device only.
  Reaching the limit never removes an existing collection: new work is refused, skipped or
  held as an unsaved link collection until there is room.
- Nothing is uploaded. The link carries the pins; only collections and display
  preferences stay in this browser. Collection names never travel in a link.
