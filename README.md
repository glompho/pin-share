# Pinboard — one pin, in the link

A stripped-back version of [Works Pins](../works-pins/): the same hand-drawn Climbing Works
floor plan, but no server, no database, no accounts — and almost no interface. No header, no
logo, no sidebar: the plan fills the window and one shared pin sits on it. The whole pin —
coordinate, circuit colour, note, name — is encoded in the URL. Send the link, and the
recipient's browser draws the pin.

**Live:** <https://glompho.github.io/pin-share/>

![One pin shared on desktop](docs/desktop.png)

`index.html` is the entire application. Open it by double-clicking, drop it on any static
host, or email the file. It makes **zero network requests** — the plan, the font and the
code are all inside the one file.

## Use it

1. Open `index.html`.
2. Tap a spot on the plan (or press **Drop a pin**, or focus the map and press **Enter**).
3. Optionally pick the circuit colour, add a note and your name. If you don't pick a
   colour, a circuit named in the note is picked up for you.
4. **Create link** — the address bar becomes the link, and it is copied to the clipboard.
5. Send it. **Copy link** / **Share** in the pin card do it again later.

With no pin in the link, the plan is the whole page and one small button is the only prompt:

![The landing page](docs/landing.png)

![The composer](docs/composer.png)

If the note names a circuit, the matching swatch lights up while you type:

![Irn Bru picked up from the note](docs/detect.png)

The recipient sees this:

![The shared pin on a phone](docs/mobile.png)

- **Colours** are the Works circuits, in the picker's order: Blue, Green, Purple, Red,
  Irn Bru, Mint, Wasp, Murple (purple + mint) and Yellow — or **Off-piste** for a problem
  that isn't on a circuit.
- **Colour from the note.** If you haven't picked a colour, the note is scanned for a
  circuit name: “Irn Bru 24 with the hard side pull move” selects Irn Bru and writes
  `c=irn-bru` into the link. The first colour mentioned wins, an explicit choice (including
  Off-piste) is never overridden, and deleting the word goes back to Off-piste.
- **The area** (“Barrel”, “Room of Doom”, …) is not stored. It is guessed from the nearest
  hand-written label on the plan and shown in the card and on the pin.
- A link opens zoomed in on its pin, filling the screen. **Fit** (bottom right) pulls back
  to the whole plan.
- **Edit pin** re-opens the composer on a new spot. **Start over** clears the link.
- **Labels** hides the hand-written area names and leaves the clean line plan. The choice
  is remembered in `localStorage`.
- Drag to pan, scroll or pinch to zoom, and the **Find pin** button (or tapping the pin)
  zooms back to the spot. Arrow keys pan, `+`/`-` zoom when the map has focus.
- On phones the card floats over the bottom of the plan, so the map keeps almost the whole
  screen.

## The link

```
index.html#p=5109,4714&c=murple&t=Nice+crimp&n=Chris
```

| key | value |
| --- | --- |
| `p` | **required.** `x,y` — the spot as integers from 0 to 10000 across/down the plan. |
| `c` | optional circuit colour id: `blue`, `green`, `purple`, `red`, `irn-bru`, `mint`, `wasp`, `murple`, `yellow`. |
| `t` | optional note, up to 140 characters. |
| `n` | optional name, up to 30 characters. |

`#p=5109,4714` on its own is a valid link — just the coordinate. Anything after `#` never
reaches a server, so it stays out of request logs, and it works from `file://`. Unknown
colours are ignored, out-of-range coordinates are clamped to the plan, and all text is
treated as text (never HTML).

To share two spots, send two links. That is the shape of the thing.

## Hosting

Any of these work, because there is nothing to run:

- send `index.html` and let people double-click it;
- drag it into Netlify Drop, Cloudflare Pages, GitHub Pages, an S3 bucket — anywhere static;
- keep it on the gym's site at `/pin/`.

The fragment (`#…`) is what carries the pin, so static hosting is genuinely all it needs.
The copied link is built from `location.href` minus the existing fragment, which means it
also works when the page is served from a sub-path or a `file://` path.

## What was removed

| works-pins | pin-share |
| --- | --- |
| `server.js`, `data/pins.json`, `data/uploads/` | nothing — the URL is the database |
| header, logo, sidebar, pin list | the plan, one card, three buttons |
| many pins on a board | one pin |
| comments | no comments (one optional note travels with the pin) |
| photos (resized, uploaded) | none — a photo cannot live in a URL |
| server-sent events / live refresh | — |
| delete tokens, per-browser ownership | edit the hash, or start over |
| nine icon types | the circuit colours of the plan |

Kept: the plan, the paper-and-ink look, Excalifont, area detection, pan/zoom, the labels
toggle, the compact phone card.

## Working on it

```
pin-share/
├─ index.html              ← the deliverable: one self-contained file
├─ src/index.template.html ← source: markup, CSS, JS, with <!--MAP--> placeholder
├─ src/map.svg             ← the hand-drawn plan, vendored so the repo builds alone
├─ build.mjs               ← inlines src/map.svg and writes index.html
├─ check.mjs               ← browser regression checks (CDP on 127.0.0.1:9222)
├─ check-edge.mjs          ← edge cases: unicode, XSS, clamping, viewports
└─ docs/                   ← screenshots above
```

```bash
node build.mjs     # rebuild index.html after editing the template
node check.mjs     # 67 checks: hash round-trip, composer, edit, labels, mobile
node check-edge.mjs # 34 checks: unicode, XSS, clamping, viewports
```

The checks drive the Chrome instance started with `launch-chrome.cmd` from the DSH
workspace (`tools/chrome`), and they read `index.html` from disk — no server needed.

The map is inlined rather than linked so the page is portable. `map.svg` already embeds
Excalifont as a data URI, and an inline SVG stylesheet is document-wide, so the headings and
the plan labels share the same embedded font. `build.mjs` fails if the result still
references any external asset.

If the plan is replaced, drop the new SVG in as `src/map.svg` and rebuild. The `AREAS` table
near the top of the script holds the label anchors for area detection; the coordinates are
0–1 fractions of the plan.

## Limits worth knowing

- A link carries one spot; there is no board to browse.
- Notes are capped at 140 characters and names at 30 to keep URLs pastable. A link with
  everything filled in is around 250 characters.
- Nothing is stored anywhere. Clearing site data loses only the remembered name and the
  labels preference — the pin survives as long as you have the link.
- Anyone can edit the hash by hand. That is the feature.
