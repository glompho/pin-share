# Working on this repo

Read [GUIDE.md](GUIDE.md) for the code map, runtime flows, storage rules and
UI/test pitfalls, and [README.md](README.md) for user-facing behavior and the
commit/push workflow.

## Commit as you go

A feature lands as its own commit as soon as it works, before starting the next
thing. The definition of ready, when bundling is right and the subject/body
style are in [README → Committing](README.md#committing); the short version is:

- Rebuild (`npm run build`), then check the result and tests the repo defines.
- `npm test` always passes; run the browser checks before pushing a page change.
- `npm run check:commit` catches a stale page, shell cache or scratch files.

## Pushing

`npm run verify` is the local gate. Once it passes, push — Pages deploys from
`main` without waiting for the remote CI run, so do not rely on CI to catch a
broken page and do not sit watching it after pushing.
