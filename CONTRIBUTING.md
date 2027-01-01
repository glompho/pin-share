# Contributing

Works Pins is a dependency-light static app: vanilla ES modules bundled by
esbuild into one `index.html`, with Node's built-in test runner and
Puppeteer-driven Chrome checks. The canonical commit and push rules live in
[README -> Committing](README.md#committing); this page is the practical
checklist beside them.

New to the code first? Read the
[developer tour](docs/developer-tour.md), then [GUIDE.md](GUIDE.md) for deep
invariants and pitfalls, and [docs/data-formats.md](docs/data-formats.md)
before touching links, storage or imports.

## Setup

- **Node 22.12 or newer** (`engines` in `package.json`).
- **Chrome or Chromium** for browser checks. They reuse a browser on
  `http://127.0.0.1:9222` (`PIN_SHARE_CDP`) or launch one themselves; set
  `CHROME_PATH` if Chrome is not found automatically.
- Install pinned dev dependencies with `npm ci` (not `npm install`).

```bash
npm ci
npm test
```

## Everyday commands

| Command | What it does |
| --- | --- |
| `npm test` | Node unit tests: discovers every `test/*.test.mjs`, no browser |
| `npm run test:coverage` | Same with coverage gates (95% lines, 85% branches, 95% functions) |
| `npm run lint` | Biome formatting and lint check |
| `npm run format` | Rewrite files with the Biome formatter |
| `npm run check:types` | Strict JSDoc type checks for pure modules, UI modules and tests |
| `npm run build` | Rebuild `index.html` and refresh the shell cache name in `sw.js` |
| `npm run dev` | Serve on your LAN for a phone: builds, watches `src/`, disables caching and the service worker |
| `npm run check:build` | Fail if `index.html` or the `sw.js` cache name is stale |
| `npm run check:quick` | Fast browser smoke loop (shared flows from `file://`) |
| `npm run check` | Full browser suites in parallel isolated Chrome processes |
| `npm run check:edge` | Edge-case browser checks |
| `npm run check:offline` | Localhost app-shell checks: manifest, offline launch, update |
| `npm run verify:quick` | Lint, types, unit tests, build guard and browser smoke |
| `npm run verify` | Local gate: lint, types, tests, build guard, full browser suites, edge and offline |
| `npm run check:commit` | Stale page/shell cache, scratch and untracked files |
| `npm run docs` | Regenerate screenshots in `docs/` (only when UI/copy changes) |

`npm test`, lint and type checks are serverless and need no browser. Browser
suites run against `index.html` from `file://`; only the hosted shell needs a
server, so `npm run check:offline` starts its own throwaway localhost server.

## Running one browser suite

Suites are registered once in `scripts/checks/suites.mjs`: `links`, `composer`,
`markers`, `collections`, `files`, `sync`, `limits`, `mobile`. Each starts with
`h.begin()`, which resets storage, preferences, viewport and the page, so any
suite runs alone:

```bash
node scripts/check.mjs links
node scripts/check.mjs composer markers
```

A suite holds only its checks; shared browser setup, waits, screenshots and
helpers (`cardAction`, `rowAction`) live in `scripts/checks/harness.mjs`. Add a
check to the suite that owns the feature rather than creating a script. Stick
to state waits (`waitForSelector`, `idle`, `settle`) instead of fixed sleeps.
When changing visible copy or behaviour, update the assertions in the owning
suite and run `npm run docs` if screenshots changed.

## Where tests live

- `test/*.test.mjs` - unit tests for pure modules (`board`, `store`, `geometry`,
  `files`, `poster`, `svg-plan`), store fuzzing, build guards, cross-file contracts and
  documentation links/commands. Run with `npm test`.
- `test-support/` - shared test helpers (kept outside `test/` so Node's test
  discovery does not treat them as suites).
- `scripts/checks/` - browser suites for the full UI flows, grouped by feature.
- `scripts/check-edge.mjs`, `scripts/check-quick.mjs`,
  `scripts/check-offline.mjs` - edge cases, the fast smoke loop and the hosted
  shell suite.

## Committing

Follow **one feature per commit**, landed as soon as it works instead of at the
end of a session. Keeping commits small and green makes them reviewable,
bisectable and revertible. The full definition of ready, bundling exceptions
and subject/body style live in [README -> Committing](README.md#committing);
the short version:

1. **Rebuild the generated files.** `index.html` is generated from `src/` by
   `scripts/build.mjs`; never edit it by hand. `npm run build` also rewrites the
   `pinboard-shell-<hash>` cache name in `sw.js` from the shell contents. Commit
   the rebuilt `index.html` and `sw.js` with the source change; `npm run
   check:build` proves they are current.
2. **Run the tests that cover it.** `npm test` always passes (plus
   `npm run lint` and `npm run check:types`); run `npm run check:quick` while
   iterating and the relevant browser suite for UI changes. If browser checks
   cannot run in your environment, say so in the commit message instead of
   implying they passed.
3. **Check the commit.** `npm run check:commit` catches a stale page or shell
   cache, scratch files and untracked files. Stage only what belongs to the
   change.

Write the subject as an imperative instruction - "Settle a picked spot onto
the nearest wall", not "Settled...". Use the body for why the change exists and
the cause of a bug when that is worth remembering; the diff already shows what
changed. Keep source, its tests, the rebuilt page and any matching README or
screenshot update in the same commit.

**When bundling is right:** keep a change together if it cannot work apart -
a guard and its test, a rename and its call sites, a fix that needs a new
check. Do not split if an intermediate commit would fail its own tests.

## Before pushing

`npm run verify` is the local gate. Once it passes, push. GitHub Pages deploys
from `main` without waiting for the remote CI run, so do not rely on CI to
catch a broken page and do not sit watching the run after pushing.

```bash
npm run verify
```

## Where to read next

- [README.md](README.md) - user-facing behaviour, limits and the canonical
  [Committing](README.md#committing) rules.
- [docs/developer-tour.md](docs/developer-tour.md) - 10-minute code tour,
  glossary, layer map and one end-to-end trace.
- [GUIDE.md](GUIDE.md) - runtime model, storage invariants, UI traps, change
  checklists and the suite map.
- [docs/data-formats.md](docs/data-formats.md) - URL hash, localStorage, export
  and import formats, limits and compatibility cautions.
