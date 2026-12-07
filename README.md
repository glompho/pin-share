# Pinboard

One pin, in the link. A single-file share page for The Climbing Works floor plan: pick a
spot, add a note, send the URL.

**Live:** <https://glompho.github.io/pin-share/>

![A shared pin on desktop](docs/desktop.png)

## Use it

`index.html` is the whole application. No server, no accounts, no network requests — the
plan and the font are inlined, and the pin lives in the URL.

1. Tap a spot on the plan (or press **Drop a pin**, or focus the map and press **Enter**).
2. Optionally pick a circuit colour, add a note and your name.
3. **Create link** puts the pin in the address bar and copies it. Send it.

![The composer](docs/composer.png)

- Colours are the Works circuits: Blue, Green, Purple, Red, Irn Bru, Mint, Wasp, Murple
  (purple + mint) and Yellow — or **Off-piste**.
- If you don't pick a colour, one named in the note is picked up for you (“Irn Bru 24 with
  the hard side pull move” → Irn Bru). The first number in the note fills the **Number**
  field, and both ride on the pin: the bubble shows 24, the card reads “Irn Bru 24”. An
  explicit choice or typed number always wins.
- The area (“Barrel”, “Room of Doom”) is guessed from the nearest label on the plan and is
  never stored.
- **Edit pin** moves it, **Start over** clears the link. **Place Labels** hides the area
  names; the chevron on the card tucks it away, and **Details** brings it back.
- Drag or pinch to pan, scroll to zoom. Arrow keys pan and `+`/`-` zoom when the map has
  focus.

## The link

```
https://glompho.github.io/pin-share/#p=5109,4714&c=murple&num=24&t=Nice+crimp&n=Chris
```

| key | value |
| --- | --- |
| `p` | **required.** `x,y` — the spot as integers 0–10000 across/down the plan. |
| `c` | optional colour id: `blue`, `green`, `purple`, `red`, `irn-bru`, `mint`, `wasp`, `murple`, `yellow`. |
| `num` | optional problem number, up to 4 digits. |
| `t` | optional note, up to 140 characters. |
| `n` | optional name, up to 30 characters. |

`#p=5109,4714` on its own is a valid link. Everything after `#` stays in the browser — it is
never sent to a server, so it works from `file://` too. Unknown colours are ignored,
out-of-range coordinates are clamped, and text is always treated as text.

## Hosting

`index.html` is a static file: open it, send it, or drop it on GitHub Pages, Netlify,
Cloudflare Pages or any bucket. Links are built from the current URL, so sub-paths work.

## Working on it

```
index.html               the built, self-contained page
src/index.template.html  source: markup, CSS and JS
src/map.svg              the hand-drawn plan
build.mjs                inlines src/map.svg → index.html
check.mjs                browser checks (85)
check-edge.mjs           edge cases (34)
docs/                    screenshots
```

```bash
node build.mjs
node check.mjs        # 85 checks, drives a local Chrome over CDP on port 9222
node check-edge.mjs
```

## Limits

- One pin per link.
- Notes ≤140 characters and names ≤30, to keep URLs pastable.
- Nothing is stored: the link is the whole pin.
