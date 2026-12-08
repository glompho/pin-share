# Pinboard

Pins in the link. A single-file share page for The Climbing Works floor plan: drop one pin
or thirty-four, add problems and numbers, and send the URL.

**Live:** <https://glompho.github.io/pin-share/>

![A board of pins](docs/board.png)

## Use it

`index.html` is the whole application. No server, no accounts, no network requests — the
plan and the font are inlined, and the pins live in the URL.

1. Tap a spot on the plan to drop a pin (or press **Drop a pin** / **Add pin**).
2. Optionally pick a circuit colour and add a note. If you don't pick a colour, one named
   in the note is used; the first number in the note fills the **Number** field.
3. **Create link** puts the board in the address bar and copies it — including which pin is
   selected. Send it.
4. Tap a pin to select it, or **Problems (n)** to swap the card for the list and jump
   between them.

![The composer](docs/composer.png)

- Colours are the Works circuits: Blue, Green, Purple, Red, Irn Bru, Mint, Wasp, Murple
  (purple + mint) and Yellow — or **Off-piste**.
- The area (“Barrel”, “Room of Doom”) is guessed from the nearest label and never stored.
- **Circuits flow.** A new pin takes the last pin's colour and its number + 1 — Murple 24 is
  followed by Murple 25 — while a colour or number typed in the note still wins.
- **Edit pin** moves it; **Remove** asks once, then deletes it.
- **Problems (n)** replaces the card with a scrollable list; pick a row to go back to that
  pin's details.
- **Saved** keeps the current board in this browser under a name; load or delete it later
  (delete asks once).
- **Pin display** — the segmented control on the right shows full pins, mid-size numbered
  dots, or hides them. The choice is remembered.
- **Markers** — each pin's number bubble is nudged around its pin, avoiding the pins'
  exact spots first, then other bubbles, and the hand-drawn wall lines last. The stem
  still points at the exact spot.
- **Place Labels** hides the area names; the chevron on the card tucks it away, and
  **Details** brings it back.
- Drag or pinch to pan, scroll to zoom. Arrow keys pan and `+`/`-` zoom when the map has
  focus.

![Dots only](docs/dots.png)

![The problems list in the card](docs/card-list.png)

![Saved boards](docs/saved.png)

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
Cloudflare Pages or any bucket.

## Working on it

```
index.html               the built, self-contained page
src/index.template.html  source: markup, CSS and JS
src/map.svg              the hand-drawn plan
build.mjs                inlines src/map.svg → index.html
check.mjs                browser checks (128)
check-edge.mjs           edge cases (34)
docs/                    screenshots
```

```bash
node build.mjs
node check.mjs        # 128 checks, drives a local Chrome over CDP on port 9222
node check-edge.mjs
```

## Limits

- Up to 40 pins per link. Long links warn when copied — notes are what stretch them.
- Notes ≤140 characters.
- Up to 25 saved boards per browser; they live in `localStorage`, on that device only.
- Nothing else is stored: the link is the whole board.
