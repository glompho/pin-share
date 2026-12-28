# Future ideas

A short parking place for ideas that are worth remembering but are not being
built yet. Current behaviour still lives in [README.md](../README.md) and the
implementation notes in [GUIDE.md](../GUIDE.md).

## Worth picking up next

Nothing is queued here right now. The share-card ideas - QR codes, shorter
section/base36 links with live length feedback, and the circuit summary/filter -
and session check-off (local done ticks) are implemented.

## Saved for later

Nothing is parked here right now.

## Deliberately not doing

- **Free-text search in the problems list** — consciously not doing. The
  circuit summary/filter chips cover the common case without adding another
  field to the small card; revisit only if circuit filtering still leaves lists
  too long.
- **Live pin dragging on the plan** — consciously rejected. Dragging a pin
  directly conflicts with panning and pinching the plan on touch screens, which
  is a worse trade than the extra **Move** step. Keep the explicit **Move** →
  tap flow; this should only be revisited if the gesture model itself changes.
