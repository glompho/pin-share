import {
  boardHash,
  copyPins,
  detectColour,
  detectNumber,
  readBoard,
  readSelected,
  suggestedPinNumber,
} from './board.mjs';
import {
  adoptHashBoard,
  askNewCollection,
  clearCollectionsUndo,
  clearRemotePending,
  closeNewCollection,
  dismissRowState,
  duplicateCollection,
  exportAll,
  fitCollectionRows,
  flushRemoteChange,
  focusDeleteChoice,
  handleImportFile,
  leaveAbout,
  markUpdateReady,
  newCollection,
  openCollections,
  resetSheetEditors,
  showAbout,
  stopSavedStatusTimer,
  syncFromOtherTab,
  undoDeleteCollection,
} from './collections-ui.mjs';
import {
  closeColourPicker,
  closeComposer,
  discardComposerDraft,
  moveSelectedPin,
  openComposer,
  openedAt,
  populateColours,
  resetComposer,
  setNumber,
  startPicking,
  stopPicking,
  submitPin,
  syncColours,
  syncComposerDraft,
  toggleColourPicker,
  updateNumberField,
} from './composer.mjs';
import { t } from './copy.mjs';
import {
  $,
  aimState,
  clamp,
  clearEditingState,
  cursorState,
  DRAG_SLOP,
  els,
  hideAim,
  mobileQuery,
  normalisedAt,
  pointers,
  showAim,
  snappedPoint,
  state,
  world,
  writeHash,
} from './core.mjs';
import { restoreDialogFocus, trapDialogTab } from './dialog-focus.mjs';
import { hideToast, toast, toastUndo } from './feedback.mjs';
import { clearHistory, commit, redo, refreshUndoControls, restoring, undo } from './history.mjs';
import { wireInlineRename } from './inline-rename.mjs';
import {
  buildWalls,
  placeBubbles,
  renderMarkers,
  resetBubbleStyles,
  scheduleBubbles,
  tidyMarkers,
} from './markers.mjs';
import { renameCurrentCollection, renameStoredCollection } from './persistence.mjs';
import {
  apply,
  applyPinMode,
  beginPersonalNoteEdit,
  cancelPersonalNoteEdit,
  centreOn,
  clampPan,
  clearDonePins,
  closeCardMenu,
  closeProblems,
  commitPersonalNoteEdit,
  cyclePinMode,
  deleteSelected,
  endZoomPeek,
  fitBase,
  flushPersonalNoteEdit,
  focusBoard,
  installHooks,
  loadDetails,
  loadLabels,
  loadPinMode,
  loadSnap,
  MAX_ZOOM,
  nudgeZoomControls,
  personalNoteInputChanged,
  relayout,
  render,
  scaleAround,
  screenCentrePoint,
  setDetails,
  setHideDone,
  setLabels,
  setProblemSort,
  setSnap,
  stepPin,
  toggleCardMenu,
  togglePinDone,
  toggleProblems,
  updateChromeVar,
  ZOOM_FIT_EPSILON,
  zoomAt,
  zoomFromCentre,
} from './runtime.mjs';
import {
  closeShareCard,
  copyShareLink,
  downloadShareQr,
  includeAllShareCircuits,
  printShareCard,
  resetShareCard,
  runShareOption,
  setShareFormat,
  setShareNotes,
} from './share-card.mjs';
import { COLLECTIONS_KEY, collectionById, readCollections } from './store.mjs';

/**
 * @typedef {Object} PanStart
 * @property {number} x
 * @property {number} y
 * @property {number} tx
 * @property {number} ty
 */

/**
 * @typedef {Object} PinchState
 * @property {number} dist
 * @property {number} zoom
 * @property {{ x: number, y: number }} mid
 */

/* Movement under this many pixels is a tap, not a drag. */
const TAP_SLOP = 5;

const ARROW_PANS = {
  ArrowLeft: [1, 0],
  ArrowRight: [-1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

/**
 * App entry: pointer/tap gestures, event binding and boot. Owns the top-level
 * imports and wires the feature modules into the runtime hooks.
 *
 * @type {PanStart | null}
 */
let panStart = null;

let moved = false;

/** @type {PinchState | null} */
let pinch = null;

let multi = false;

/**
 * With a mouse or pen there is no press to wait for: as soon as picking starts
 * and whenever the cursor moves over the plan, preview the spot under it. A
 * finger only previews while it is down (see onPointerDown).
 *
 * @param {PointerEvent} event
 */
function onHoverMove(event) {
  if (event.pointerType && event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
  cursorState.sawMouse = true;
  cursorState.last = { x: event.clientX, y: event.clientY };
  if (!state.picking || pointers.size) return;
  const point = normalisedAt(event.clientX, event.clientY);
  if (point) showAim(point);
  else hideAim();
}

/** Current distance and midpoint of the first two active pointers. */
function pointerPair() {
  const [a, b] = [...pointers.values()];
  return {
    dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
    mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
  };
}

/** @param {PointerEvent} event */
function onPointerDown(event) {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  if (/** @type {Element} */ (event.target).closest('button, .pin, .zoom, .pickbar, .map-tool')) return;

  if (event.pointerType === 'mouse' || event.pointerType === 'pen') {
    cursorState.sawMouse = true;
    cursorState.last = { x: event.clientX, y: event.clientY };
  }

  els.viewport.setPointerCapture(event.pointerId);
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  multi = pointers.size > 1;

  if (pointers.size === 1) {
    panStart = { x: event.clientX, y: event.clientY, tx: state.tx, ty: state.ty };
    moved = false;
    /* Pressing while picking previews the landing spot straight away. */
    if (state.picking) {
      const point = normalisedAt(event.clientX, event.clientY);
      if (point) showAim(point);
    }
  } else if (pointers.size === 2) {
    /* A second finger means a pinch, never a placement. */
    hideAim();
    panStart = null;
    pinch = { ...pointerPair(), zoom: state.zoom };
    moved = true;
  }
}

/** @param {PointerEvent} event */
function onPointerMove(event) {
  if (!pointers.has(event.pointerId)) return;
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  cursorState.last = { x: event.clientX, y: event.clientY };
  const rect = els.viewport.getBoundingClientRect();

  if (pointers.size === 1 && panStart) {
    const dx = event.clientX - panStart.x;
    const dy = event.clientY - panStart.y;
    const dragDistance = Math.hypot(dx, dy);
    if (dragDistance > TAP_SLOP) moved = true;
    if (moved) {
      /* A drag is a pan, not a placement: the aim marker would point at a
         spot that is scrolling away under it, so it steps aside. Small
         corrections inside DRAG_SLOP still preview, so a held finger can be
         aimed before it lifts. */
      if (!aimState.visible || dragDistance > DRAG_SLOP) hideAim();
      state.tx = panStart.tx + dx;
      state.ty = panStart.ty + dy;
      clampPan();
      apply();
      if (state.picking && aimState.visible && dragDistance <= DRAG_SLOP) {
        const point = normalisedAt(event.clientX, event.clientY);
        if (point) showAim(point);
      }
    } else if (state.picking) {
      const point = normalisedAt(event.clientX, event.clientY);
      if (point) showAim(point);
      else hideAim();
    }
  } else if (pointers.size === 2 && pinch) {
    hideAim();
    const { dist, mid } = pointerPair();
    const target = clamp(pinch.zoom * (dist / pinch.dist), 1, MAX_ZOOM);
    if (state.zoom <= ZOOM_FIT_EPSILON && target > state.zoom) nudgeZoomControls();
    const px = mid.x - rect.left;
    const py = mid.y - rect.top;
    scaleAround(px, py, target);
    state.tx += mid.x - pinch.mid.x;
    state.ty += mid.y - pinch.mid.y;
    pinch.mid = mid;
    clampPan();
    apply();
  }
}

/** @param {PointerEvent} event */
function onPointerUp(event) {
  if (!pointers.has(event.pointerId)) return;
  const wasSingle = pointers.size === 1;
  pointers.delete(event.pointerId);

  if (pointers.size === 0) {
    const shouldTap = wasSingle && !moved && !multi && event.type === 'pointerup';
    panStart = null;
    pinch = null;
    multi = false;
    hideAim();
    if (shouldTap) handleTap(event);
  } else if (pointers.size < 2) {
    pinch = null;
    moved = true;
    const [remaining] = [...pointers.values()];
    if (remaining) panStart = { x: remaining.x, y: remaining.y, tx: state.tx, ty: state.ty };
  }
}

/** @param {PointerEvent} event */
function handleTap(event) {
  if (/** @type {Element} */ (event.target).closest('button, a, .pickbar, .zoom, .map-tool')) return;
  const point = normalisedAt(event.clientX, event.clientY);
  if (!point) return;
  if (!state.picking && state.pins.length) {
    /* A tap on the plan that isn't on a pin means "look at the board": the
       pin is let go, and the card goes with it. */
    clearSelection();
    return;
  }
  const spot = snappedPoint(point);
  if (state.moving) {
    moveSelectedPin(spot);
    return;
  }
  openComposer(spot.x, spot.y, null, spot.snapped);
}

/** @param {WheelEvent} event */
function onWheel(event) {
  event.preventDefault();
  const rect = els.viewport.getBoundingClientRect();
  const factor = Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0016));
  zoomAt(event.clientX - rect.left, event.clientY - rect.top, factor);
}

/* Let go of the selected pin: the ring goes, the link forgets the selection,
   and a card that was open goes with it. */
function clearSelection() {
  if (state.selected === null) return;
  flushPersonalNoteEdit();
  closeCardMenu();
  state.selected = null;
  state.cardView = 'details';
  writeHash(state.pins);
  render();
  if (state.zoom < ZOOM_FIT_EPSILON) relayout();
}

/* ------------------------------------------------------------------ boot --- */

function bind() {
  bindBoardControls();
  bindCollectionsSheet();
  bindShareCard();
  bindCollectionCommands();
  bindDetailsControls();
  bindBoardRename();
  bindViewportControls();
  bindComposerControls();
  bindKeyboardShortcuts();
  bindWindowEvents();
}

function bindBoardControls() {
  for (const button of [els.dropBtn, els.boardAdd, els.addBtn]) {
    button.addEventListener('click', () => startPicking());
  }
  els.tidyBtn.addEventListener('click', tidyMarkers);
  els.pickCancel.addEventListener('click', () => {
    stopPicking({ restoreFocus: true });
    if (state.draft) closeComposer();
  });
  els.snapBtn.addEventListener('click', () => setSnap(!state.snap));
  els.undoBtn.addEventListener('click', undo);
  els.redoBtn.addEventListener('click', redo);
  els.cardMenuBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    toggleCardMenu();
  });
  document.addEventListener('pointerdown', (event) => {
    if (els.cardMenu.hidden) return;
    if (!(event.target instanceof Element)) return;
    if (event.target.closest('#cardMenu, #cardMenuBtn')) return;
    closeCardMenu();
  });
  els.editBtn.addEventListener('click', () => {
    closeCardMenu();
    if (state.selected === null) return;
    const pin = state.pins[state.selected];
    if (!pin) return;
    state.editingIndex = state.selected;
    openComposer(pin.x, pin.y, pin);
  });
  els.moveBtn.addEventListener('click', () => {
    closeCardMenu();
    if (state.selected === null) return;
    startPicking({ moving: true });
  });
  els.deleteBtn.addEventListener('click', deleteSelected);
  els.problemsBtn.addEventListener('click', toggleProblems);
  els.prevPin.addEventListener('click', () => stepPin(-1));
  els.nextPin.addEventListener('click', () => stepPin(1));
  els.pinDoneBtn.addEventListener('click', () => {
    if (state.selected !== null) togglePinDone(state.selected);
  });
  els.clearDoneBtn.addEventListener('click', clearDonePins);
  els.problemSort.addEventListener('change', () => setProblemSort(els.problemSort.value));
  els.hideDoneBtn.addEventListener('click', () => setHideDone(!state.hideDone));
}

function bindCollectionsSheet() {
  els.savedBtn.addEventListener('click', openCollections);
  els.collectionsUndo.addEventListener('click', undoDeleteCollection);
  els.aboutBtn.addEventListener('click', showAbout);
  els.aboutBackBtn.addEventListener('click', () => leaveAbout());
  for (const button of document.querySelectorAll('[data-collections-close]')) {
    button.addEventListener('click', () => els.collections.close());
  }
  els.collections.addEventListener('click', (event) => {
    if (event.target === els.collections) els.collections.close();
  });
  els.collections.addEventListener('keydown', (event) => trapDialogTab(els.collections, event));
  els.collections.addEventListener('cancel', (event) => {
    if (dismissRowState() || leaveAbout()) event.preventDefault();
  });
  els.collections.addEventListener('close', () => {
    if (els.shareCard.open) els.shareCard.close();
    stopSavedStatusTimer();
    resetSheetEditors();
    clearCollectionsUndo();
    els.newCollectionForm.hidden = true;
    els.newCollectionName.value = '';
    restoreDialogFocus(els.collections);
  });
}

function bindShareCard() {
  els.shareCard.addEventListener('keydown', (event) => trapDialogTab(els.shareCard, event));
  for (const button of document.querySelectorAll('[data-share-close]')) {
    button.addEventListener('click', () => closeShareCard());
  }
  els.shareCard.addEventListener('click', (event) => {
    if (event.target === els.shareCard) closeShareCard();
  });
  els.shareCard.addEventListener('close', () => resetShareCard());
  els.shareGoBtn.addEventListener('click', () => {
    void runShareOption();
  });
  els.shareCopyBtn.addEventListener('click', () => {
    void copyShareLink();
  });
  els.shareLinkQr.addEventListener('click', downloadShareQr);
  els.sharePrintBtn.addEventListener('click', printShareCard);
  els.shareCircuitsAll.addEventListener('click', includeAllShareCircuits);
  for (const button of document.querySelectorAll('[data-share-tab]')) {
    button.addEventListener('click', () => {
      setShareFormat(/** @type {'png'|'svg'|'link'} */ (button.getAttribute('data-share-tab')));
    });
  }
  for (const button of document.querySelectorAll('[data-share-notes]')) {
    button.addEventListener('click', () => {
      setShareNotes(button.getAttribute('data-share-notes') === 'true');
    });
  }
}

function bindCollectionCommands() {
  els.newCollectionBtn.addEventListener('click', askNewCollection);
  els.newCollectionForm.addEventListener('submit', (event) => {
    event.preventDefault();
    newCollection();
  });
  els.newCollectionCancel.addEventListener('click', () => closeNewCollection());
  els.newCollectionName.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    closeNewCollection();
  });
  els.duplicateBtn.addEventListener('click', duplicateCollection);
  els.importBtn.addEventListener('click', () => {
    els.importFile.value = '';
    els.importFile.click();
  });
  els.importFile.addEventListener('change', handleImportFile);
  els.exportAllBtn.addEventListener('click', exportAll);
  els.warningExportBtn.addEventListener('click', exportAll);
  els.warningDeleteBtn.addEventListener('click', focusDeleteChoice);
}

function bindDetailsControls() {
  els.toastAction.addEventListener('click', () => {
    if (!toastUndo) return;
    const undo = toastUndo;
    hideToast();
    undo.run();
  });

  els.personalNoteToggle.addEventListener('click', beginPersonalNoteEdit);
  els.personalNoteInput.addEventListener('input', personalNoteInputChanged);
  els.personalNoteInput.addEventListener('blur', commitPersonalNoteEdit);
  els.personalNoteInput.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      cancelPersonalNoteEdit();
      return;
    }
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      els.personalNoteInput.blur();
    }
  });

  els.cardHide.addEventListener('click', () => {
    closeCardMenu();
    setDetails(false);
  });
  els.cardShow.addEventListener('click', () => setDetails(true));
  els.boardHide.addEventListener('click', () => setDetails(false));
}

function bindBoardRename() {
  const boardRename = wireInlineRename(els.boardNameInput, {
    onCommit: (value, reason) => {
      const previous = els.boardName.textContent || '';
      els.boardNameInput.hidden = true;
      els.boardName.hidden = false;
      const result = renameCurrentCollection(value);
      if (result.ok && result.entry && result.entry.name !== previous) {
        const renamed = result.entry;
        const canUndo = !result.created && Boolean(result.previous);
        toast(
          t('collections.renamed', { name: renamed.name }),
          canUndo
            ? {
                label: t('common.undo'),
                run: () => {
                  const back = renameStoredCollection(renamed.id, result.previous);
                  if (!back.ok || !back.entry) return;
                  render();
                  toast(t('collections.renamed', { name: back.entry.name }));
                },
              }
            : null,
        );
      }
      render();
      if (reason === 'enter') els.boardName.focus({ preventScroll: true });
    },
    onCancel: () => {
      els.boardNameInput.hidden = true;
      els.boardName.hidden = false;
      render();
      els.boardName.focus({ preventScroll: true });
    },
  });
  els.boardName.addEventListener('click', () => {
    if (els.boardNote.hidden || !els.boardNameInput.hidden) return;
    boardRename.reset();
    els.boardNameInput.value = els.boardName.textContent || '';
    els.boardName.hidden = true;
    els.boardNameInput.hidden = false;
    els.boardNameInput.focus({ preventScroll: true });
    els.boardNameInput.select();
  });
}

function bindViewportControls() {
  els.labelsBtn.addEventListener('click', () => setLabels(!state.labels));
  els.pinSizeBtn.addEventListener('click', cyclePinMode);
  $('zoomIn').addEventListener('click', () => zoomFromCentre(1.5));
  $('zoomOut').addEventListener('click', () => zoomFromCentre(1 / 1.5));
  $('zoomFit').addEventListener('click', () => {
    endZoomPeek();
    centreOn(0.5, 0.5, 1, true);
  });

  els.viewport.addEventListener('wheel', onWheel, { passive: false });
  els.viewport.addEventListener('pointerdown', onPointerDown);
  els.viewport.addEventListener('pointermove', onPointerMove);
  /* Hover events fire without a button down, so a cursor previews as it moves. */
  els.viewport.addEventListener('pointermove', onHoverMove);
  els.viewport.addEventListener('pointerleave', () => {
    if (!pointers.size) hideAim();
  });
  els.viewport.addEventListener('pointerup', onPointerUp);
  els.viewport.addEventListener('pointercancel', onPointerUp);
  els.viewport.addEventListener('dblclick', (event) => event.preventDefault());
}

function bindComposerControls() {
  els.composer.addEventListener('keydown', (event) => trapDialogTab(els.composer, event));
  els.pinForm.addEventListener('submit', submitPin);
  els.colourChip.addEventListener('click', toggleColourPicker);
  els.caption.addEventListener('focus', () => closeColourPicker());
  els.composer.addEventListener('cancel', (event) => {
    event.preventDefault();
    if (!els.colourPicker.hidden) {
      closeColourPicker({ focus: els.colourChip });
      return;
    }
    closeComposer();
  });
  els.caption.addEventListener('input', () => {
    if (!state.draft) return;
    if (!state.draft.colourPicked) {
      const found = detectColour(els.caption.value);
      state.draft.colour = found || state.draft.colourBase;
      state.draft.colourDetected = Boolean(found);
      syncColours();
    }
    if (!state.draft.numberPicked) {
      const found = detectNumber(els.caption.value);
      const suggested = suggestedPinNumber(state.pins, state.draft.colour);
      state.draft.number = found || suggested;
      state.draft.numberBase = suggested;
      state.draft.numberDetected = Boolean(found);
      els.number.value = state.draft.number;
      updateNumberField();
      renderMarkers();
    }
    syncComposerDraft();
  });
  els.number.addEventListener('input', () => setNumber(els.number.value));
  for (const button of document.querySelectorAll('#composer [data-close]')) {
    button.addEventListener('click', closeComposer);
  }
  els.discardDraftBtn.addEventListener('click', discardComposerDraft);
  els.composer.addEventListener('close', resetComposer);
  els.composer.addEventListener('click', (event) => {
    if (event.target !== els.composer) return;
    // A tap that opened the sheet can still deliver its click to the backdrop.
    if (performance.now() - openedAt < 450) return;
    closeComposer();
  });
}

function bindKeyboardShortcuts() {
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !els.cardMenu.hidden) {
      closeCardMenu({ focus: true });
      return;
    }
    if (event.key === 'Escape' && state.picking && !els.composer.open) {
      stopPicking({ restoreFocus: true });
      return;
    }
    if (event.key === 'Escape' && state.cardView === 'list' && !els.composer.open && !els.collections.open) {
      closeProblems();
      return;
    }
    /* An answer asked inside the sheet takes the Escape first, so it backs out
       of the question rather than the whole sheet. */
    if (event.key === 'Escape' && els.collections.open && !els.newCollectionForm.hidden) {
      closeNewCollection();
      return;
    }
    /* Undo and redo work from anywhere the board is in view — Ctrl+Z and
       Ctrl+Shift+Z (or Ctrl+Y), and Cmd on a Mac. They stay out of the way
       while a dialog or a text field owns the keystroke, so editing a note
       still undoes typing first. */
    const mod = event.ctrlKey || event.metaKey;
    const typing =
      event.target instanceof Element ? event.target.closest('input, textarea, [contenteditable="true"]') : null;
    const inDialog = els.composer.open || els.collections.open;
    if (mod && !event.altKey && !typing && !inDialog) {
      const key = event.key.toLowerCase();
      if (key === 'z' && !event.shiftKey) {
        undo();
        event.preventDefault();
        return;
      }
      if ((key === 'z' && event.shiftKey) || key === 'y') {
        redo();
        event.preventDefault();
        return;
      }
    }
    if (
      els.composer.open ||
      els.collections.open ||
      (event.target instanceof Node && els.pinForm.contains(event.target))
    )
      return;
    if (document.activeElement !== els.viewport && event.target !== els.viewport) return;

    const step = event.shiftKey ? 120 : 44;
    const pan = ARROW_PANS[/** @type {keyof typeof ARROW_PANS} */ (event.key)];
    if (pan) {
      state.tx += pan[0] * step;
      state.ty += pan[1] * step;
      clampPan();
      apply();
      event.preventDefault();
    } else if (event.key === '+' || event.key === '=') {
      zoomFromCentre(1.4);
      event.preventDefault();
    } else if (event.key === '-') {
      zoomFromCentre(1 / 1.4);
      event.preventDefault();
    } else if (event.key === 'Enter' && !state.pins.length) {
      const point = screenCentrePoint();
      if (point) {
        const spot = snappedPoint(point);
        openComposer(spot.x, spot.y, null, spot.snapped);
        event.preventDefault();
      }
    }
  });
}

function bindWindowEvents() {
  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      relayout();
      updateChromeVar();
    }, 120);
  });

  mobileQuery.addEventListener('change', () => {
    render();
    updateChromeVar();
    relayout();
  });

  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(() => updateChromeVar());
    observer.observe(els.card);
    observer.observe(els.dropBtn);
  }

  window.addEventListener('resize', fitCollectionRows);
  window.addEventListener('pagehide', () => flushPersonalNoteEdit());

  window.addEventListener('storage', (event) => {
    if (event.key !== COLLECTIONS_KEY && event.key !== null) return;
    syncFromOtherTab();
  });

  window.addEventListener('hashchange', () => {
    /* Undo and redo write the link themselves; their own hashchange must not
       be mistaken for someone pasting a new board in. */
    if (restoring) return;
    clearRemotePending();
    // A new link supersedes whatever was half-written in the composer or card.
    flushPersonalNoteEdit();
    if (els.composer.open) closeComposer();
    if (els.collections.open) els.collections.close();
    state.cardView = 'details';
    state.circuitFilter = null;
    state.problemSort = 'plan';
    state.hideDone = false;

    const next = readBoard(location.hash);
    if (!next.length) {
      if (!state.pins.length) return;
      clearHistory();
      state.pins = [];
      state.selected = null;
      clearEditingState();
      render();
      relayout();
      return;
    }
    const nextSelected = readSelected(location.hash, next.length);
    if (boardHash(next, nextSelected) === boardHash(state.pins, state.selected)) return;

    clearHistory();
    /* A link is somebody else's board: it arrives as a collection of its own
       unless we already hold that board. */
    adoptHashBoard(next, nextSelected ?? 0);
    clearEditingState();
    state.details = true;
    render();
    fitBase();
    focusBoard(true);
  });
}

function boot() {
  installHooks({
    renderMarkers,
    scheduleBubbles,
    placeBubbles,
    resetBubbleStyles,
    commit,
    undo,
    flushRemote: flushRemoteChange,
  });
  populateColours();
  setLabels(loadLabels());
  setSnap(loadSnap());
  state.details = loadDetails();
  state.pinMode = loadPinMode();
  bind();
  applyPinMode();
  world.wallGrid = buildWalls();
  refreshUndoControls();

  /* The board comes from the link when there is one, and from the collection
     last open when there is not. Either way a collection ends up current, so
     the next edit has somewhere to save. */
  const board = readBoard(location.hash);
  if (board.length) {
    adoptHashBoard(board, readSelected(location.hash, board.length) ?? 0);
  } else {
    const store = readCollections();
    const current = collectionById(store, store.current);
    if (current) {
      state.collectionId = current.id;
      state.pins = copyPins(current.pins);
      state.selected = state.pins.length ? 0 : null;
      if (state.pins.length) writeHash(state.pins);
    }
  }

  render();
  fitBase();
  if (state.pins.length) focusBoard(false);
  else centreOn(0.5, 0.5, 1, false);
}

function installHostShell() {
  if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
  if (!window.isSecureContext || !('serviceWorker' in navigator)) return;
  /* On a first visit the worker claims the page as well; only a later
     controller change means an update replaced an existing shell. */
  if (navigator.serviceWorker.controller) {
    navigator.serviceWorker.addEventListener('controllerchange', () => markUpdateReady(), { once: true });
  }
  navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }).catch(() => {
    /* Offline is an extra: a browser that refuses the worker still has the page. */
  });
}

boot();
installHostShell();
