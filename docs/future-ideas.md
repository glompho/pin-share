# Future ideas

A short parking place for ideas that are worth remembering but are not being
built yet. Current behaviour still lives in [README.md](../README.md) and the
implementation notes in [GUIDE.md](../GUIDE.md).

## Worth picking up next

The share-card ideas - QR codes, shorter section/base36 links with live length
feedback, and the circuit summary/filter - and session check-off (local done
ticks) are implemented. These usability ideas are queued next:

1. **First-run tour and replayable help**
   - Show a short, dismissible walkthrough on the very first visit: tap the plan
     to drop a pin, the note fills the circuit and number chips, **Share** saves
     the collection and copies its link.
   - Keep a help entry that explains picking, Snap, done ticks and the card menu
     for anyone who wants it again.

2. **Keyboard shortcuts with a cheat sheet**
   - Add direct shortcuts for the common actions while the plan has focus: add a
     pin, move/edit/delete the selected pin, walk pins with `[` and `]`, and
     toggle the problems list; `?` shows the list.
   - Never steal keys while typing in a note, collection name or number field.

3. **Don't lose a half-written pin**
   - Closing the composer or switching collections with text in the note should
     ask before discarding, or keep a draft that restores when it reopens.
   - Escape, the back/close control and tapping the backdrop should all follow
     the same rule; an empty composer closes without a prompt.

4. **Number stepper beside the inline Number field**
   - Add minus/plus controls (and Up/Down keys) to change the number one step at a
     time, with thumb-sized targets on phones.
   - Typing still works as it does now, and the stepper leaves the circuit
     untouched.

5. **Sort and hide done in the problems list**
   - Let the list order rows by plan order (current), circuit then number, or
     most recently added, and add a **Hide done** toggle beside the progress
     count.
   - Both should compose with the circuit filter chips so a long session list
     stays easy to scan without adding a search field.

6. **One-tap fit view**
   - Show a **Fit** control whenever the plan is zoomed or panned, returning to
     the full sheet at the default zoom without changing the selection.
   - It gives a lost or zoomed-in phone user a way back without pinching out, and
     works with the keyboard too.

7. **Labelled undo history**
   - Let Undo open a small list of recent actions using the same labels as the
     toasts ("add of ...", "move of ...", "delete of ..."), so several steps can
     be jumped back at once.
   - Single-step Undo and the existing keyboard shortcuts stay unchanged.

8. **Save status and a way out of the limit**
   - Show a quiet line in **Share & save** such as "Saved just now" or "Saved 5
     minutes ago", and make it obvious when the current collection is an unsaved
     link collection at the 25-collection limit.
   - Beside an unsaved warning, offer the relevant next step directly: delete a
     collection or export everything.

9. **Show limit counters before input stops**
   - Near the 140-character note limit and the 40-character collection-name
     limit, show a small "n / limit" counter so people can see how much room is
     left instead of discovering the cap when typing stops.
   - Apply the same treatment wherever pasted text is truncated.

10. **Accessibility and focus pass**
    - Audit every control for an accessible name, visible focus ring, sensible
      tab order and usable target size; announce toasts and picking prompts
      politely to screen readers, and return focus to the opener when a dialog
      closes.
    - Add automated checks for names, focus return and reduced-motion handling to
      the browser suites.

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
