# Future ideas

A short parking place for ideas that are worth remembering but are not being
built yet. Current behaviour still lives in [README.md](../README.md) and the
implementation notes in [GUIDE.md](../GUIDE.md).

## Worth picking up next

These came out of the share-card review and are the promising ones to reach for
when there is room. None are implemented yet.

1. **QR code on the share card and poster**
   - Encode the collection link as a QR code locally — no external service and no
     network request.
   - Show it in the **Link** preview, and consider a small “Scan to open” code in
     the poster footer.
   - Useful for leaving a session plan somewhere without needing a phone to hand
     over, or for sharing across devices in person.

2. **Compress links further**
   - Circuit sections in `src/board.mjs` already remove repeated colour names;
     the next saving is the coordinates and numbers themselves, for example
     base36-encoding coordinates.
   - Also consider showing the link length or a live “link is long” warning in
     the **Link** preview before sharing, instead of only warning in the toast
     after copying.
   - Still in development, so the link shape can change if it is worth it.

3. **Circuit summary and filter**
   - A compact summary of counts per circuit that can act as filter chips: tap a
     circuit to highlight its pins, dim the rest, and filter the pin list.
   - Most useful once a board has many pins and the list gets long.
   - Likely touches `src/runtime.mjs`, `src/markers.mjs` and the card/list UI.

## Saved for later

- **Session check-off** — let pins be marked as done/tried during a session.
  - Keep it local to the collection (not in the shared link), with a subtle tick
    in the card and list.
  - Storage shape, clearing a check, and what happens when a collection is
    deleted or duplicated can be decided when this is picked up.

## Deliberately not doing

- **Live pin dragging on the plan** — consciously rejected. Dragging a pin
  directly conflicts with panning and pinching the plan on touch screens, which
  is a worse trade than the extra **Move** step. Keep the explicit **Move** →
  tap flow; this should only be revisited if the gesture model itself changes.
