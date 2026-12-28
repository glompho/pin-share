# Working on this repo

For a map of the code, runtime flows, storage rules and UI/test pitfalls, read
[GUIDE.md](GUIDE.md).

## Commit as you go

A feature lands as its own commit as soon as it works, not at the end of the
session. Commit before starting the next thing, while the intermediate state
still builds and its tests still pass; a split made afterwards produces commits
that never existed to be tested, so they cannot be bisected or reverted. If a
split would leave a commit that fails its own tests, keep the pieces together.

A commit is ready when:

- `npm run build` has been rerun — `index.html` and `sw.js`'s cache name are
  generated, and `npm run check:build` proves they are in step with the sources.
- Its tests pass: `npm test` always. While iterating, `npm run verify:quick`
  (unit + build guard + browser smoke) gives fast feedback; before pushing a
  page change, run the full `npm run verify` (or `npm run check` and `npm run
  check:edge`). If the browser checks could not run, say so in the message
  rather than implying they passed.
- It does one thing: source, its tests, the rebuilt page and the README line
  belong together; two unrelated features do not.

`npm run check:commit` checks the part a machine can (a stale page, scratch
files). Write the subject as an instruction ("Settle a picked spot onto the
nearest wall"), and use the body for why the change exists; a bug fix worth
remembering names its cause.

`README.md` → [Committing](README.md#committing) is the fuller version, with
when bundling is the right call and what to do before pushing: a push to
`main` deploys.

## Pushing

A local `npm run verify` is the gate. Once it passes, push — do not wait for
the remote CI run, and do not sit watching it afterwards.

The reason the local run matters more here than usual: the Pages deploy does
not wait for `verify`, so whatever is pushed is published whether or not the
checks would have passed.

