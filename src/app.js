(() => {
  'use strict';

  /* The pure board logic (codec, colours, note parsing), the collection store
     and the shared plan geometry are inlined at build time — edit
     src/board.mjs, src/store.mjs and src/geometry.mjs, not this copy. */
  /*BOARD*/
  /*STORE*/
  /*GEOMETRY*/

  /* ------------------------------------------------------------- constants --- */

  /* The map size and the area-label anchors are generated from src/map.svg by
     build.mjs. Edit the drawing, not this block. */
  const MAP = /*MAP_DIMS*/ { w: 1, h: 1 };
  const AREAS = /*AREAS_TABLE*/ [];
  const MAX_ZOOM = 6;
  const LABELS_KEY = 'pinboard.labels.v1';
  const SNAP_KEY = 'pinboard.snap.v1';
  const CARD_KEY = 'pinboard.card.v1';

  /* ------------------------------------------------------------------ dom --- */

  const $ = (id) => document.getElementById(id);

  const els = {
    viewport: $('viewport'),
    stage: $('stage'),
    markers: $('markers'),
    aim: $('aim'),
    aimRaw: $('aimRaw'),
    card: $('card'),
    cardHide: $('cardHide'),
    cardShow: $('cardShow'),
    cardDisc: $('spotDisc'),
    cardNames: document.querySelector('.card__names'),
    cardTitle: $('spotTitle'),
    cardArea: $('spotArea'),
    cardNote: $('spotCaption'),
    cardMenu: $('cardMenu'),
    cardMenuBtn: $('cardMenuBtn'),
    boardNote: $('boardNote'),
    boardName: $('boardName'),
    boardAdd: $('boardAdd'),
    dropBtn: $('dropBtn'),
    addBtn: $('addBtn'),
    tidyBtn: $('tidyBtn'),
    editBtn: $('editBtn'),
    moveBtn: $('moveBtn'),
    deleteBtn: $('deleteBtn'),
    problemsBtn: $('problemsBtn'),
    cardDetails: $('cardDetails'),
    cardList: $('cardList'),
    pinPos: $('pinPos'),
    prevPin: $('prevPin'),
    nextPin: $('nextPin'),
    labelsBtn: $('labelsBtn'),
    labelsText: $('labelsText'),
    pinSizeBtn: $('pinSizeBtn'),
    pinSizeText: $('pinSizeText'),
    snapBtn: $('snapBtn'),
    snapText: $('snapText'),
    undoBtn: $('undoBtn'),
    redoBtn: $('redoBtn'),
    savedBtn: $('savedBtn'),
    pickbar: $('pickbar'),
    pickText: $('pickText'),
    pickCancel: $('pickCancel'),
    pickSnap: $('snapBtn'),
    problemList: $('problemList'),
    collections: $('collections'),
    collectionList: $('collectionList'),
    collectionsEmpty: $('collectionsEmpty'),
    collectionsStatusText: $('collectionsStatusText'),
    collectionsUndo: $('collectionsUndo'),
    collectionsWarning: $('collectionsWarning'),
    newCollectionBtn: $('newCollectionBtn'),
    newCollectionForm: $('newCollectionForm'),
    newCollectionName: $('newCollectionName'),
    newCollectionCancel: $('newCollectionCancel'),
    duplicateBtn: $('duplicateBtn'),
    importBtn: $('importBtn'),
    exportAllBtn: $('exportAllBtn'),
    importFile: $('importFile'),
    composer: $('composer'),
    pinForm: $('pinForm'),
    composerEyebrow: $('composerEyebrow'),
    composerTitle: $('composerTitle'),
    composerWhere: $('composerWhere'),
    colours: $('colours'),
    colourChip: $('colourChip'),
    colourChipDisc: $('colourChipDisc'),
    colourChipText: $('colourChipText'),
    colourPicker: $('colourPicker'),
    colourHint: $('colourHint'),
    numberChip: $('numberChip'),
    numberChipText: $('numberChipText'),
    numberEditor: $('numberEditor'),
    caption: $('caption'),
    number: $('number'),
    numberHint: $('numberHint'),
    savePin: $('savePin'),
    toast: $('toast'),
    toastText: $('toastText'),
    toastAction: $('toastAction'),
  };

  const mobileQuery = window.matchMedia('(max-width: 920px)');
  /* Reduced motion cuts the map's travel and the marker settle wait, not just
     the CSS transitions. */
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  const state = {
    pins: [], // [{ x, y, colour, number, caption }]
    selected: null, // index into pins
    collectionId: null, // the saved collection this tab is editing
    pendingCollectionName: '', // name to use if a full list stopped a link being saved
    detached: null, // { id, print } for a collection another tab deleted
    draft: null, // { x, y, colour, picked } while the composer is open
    composing: false, // the annotation panel is showing the composer
    picking: false,
    zoom: 1,
    tx: 0,
    ty: 0,
    baseW: 0,
    baseH: 0,
    labels: true,
    details: true,
    snap: true,
    cardView: 'details',
    pinMode: 'pin',
    moving: false,
    editingIndex: null,
  };

  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const SMALL_WORDS = new Set(['of', 'the', 'and', 'a', 'an', 'in', 'on']);
  const cap = (s) =>
    s
      .split(' ')
      .map((word, index) => (index > 0 && SMALL_WORDS.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)))
      .join(' ');

  /* --------------------------------------------------------------- helpers --- */

  function lookFor(colour) {
    if (!colour) return { bg: 'var(--ink-soft)', ink: 'var(--surface)', label: OFF_PISTE };
    return {
      bg:
        colour.colours.length > 1
          ? `linear-gradient(135deg, ${colour.colours[0]} 0 49%, ${colour.colours[1]} 49% 100%)`
          : colour.colours[0],
      ink: colour.ink,
      label: colour.label,
    };
  }

  function nearestArea(x, y) {
    let best = AREAS[0];
    let bestDistance = Infinity;
    for (const area of AREAS) {
      const dx = (x - area.x) * MAP.w;
      const dy = (y - area.y) * MAP.h;
      const distance = dx * dx + dy * dy;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = area;
      }
    }
    return best.name;
  }

  /* -------------------------------------------------------------- hash i/o --- */

  function baseUrl() {
    return location.href.split('#')[0];
  }

  function writeHash(pins) {
    if (!pins.length) {
      clearHash();
      return;
    }
    const hash = boardHash(pins, state.selected);
    if (location.hash === hash) return;
    try {
      history.replaceState(null, '', hash);
    } catch {
      location.hash = hash.slice(1);
    }
  }

  function clearHash() {
    if (!location.hash) return;
    try {
      history.replaceState(null, '', baseUrl());
    } catch {
      location.hash = '';
    }
  }

  /* ------------------------------------------------------------------ view --- */

  function chromeHeight() {
    const card = els.card.hidden ? 0 : els.card.offsetHeight;
    const note = els.boardNote.hidden ? 0 : els.boardNote.offsetHeight;
    const pick = els.pickbar.hidden ? 0 : els.pickbar.offsetHeight;
    /* Put away, the card leaves its chip on the map's edge; the tools keep
       clear of that the same way they keep clear of the card. */
    const chip = els.cardShow.hidden ? 0 : els.cardShow.offsetHeight + 12;
    return Math.max(card, note, pick, chip);
  }

  function insets() {
    const vw = els.viewport.clientWidth;
    const vh = els.viewport.clientHeight;
    if (mobileQuery.matches) {
      return { top: 14, right: 12, bottom: chromeHeight() + 22, left: 12, vw, vh };
    }
    return { top: 24, right: 24, bottom: 24, left: 24, vw, vh };
  }

  function fitBase() {
    const i = insets();
    const availW = Math.max(140, i.vw - i.left - i.right);
    const availH = Math.max(160, i.vh - i.top - i.bottom);
    const k = Math.min(availW / MAP.w, availH / MAP.h);
    state.baseW = MAP.w * k;
    state.baseH = MAP.h * k;
    els.stage.style.width = `${state.baseW}px`;
    els.stage.style.height = `${state.baseH}px`;
  }

  function screenCentre() {
    const i = insets();
    return {
      x: i.left + Math.max(0, i.vw - i.left - i.right) / 2,
      y: i.top + Math.max(0, i.vh - i.top - i.bottom) / 2,
    };
  }

  function apply() {
    els.stage.style.transform = `translate(${state.tx}px, ${state.ty}px) scale(${state.zoom})`;
    els.stage.style.setProperty('--pin-scale', String(1 / state.zoom));
    /* While the plan sits at fit, zooming is a no-op beyond fit — so the
       zoom controls stay out of the way until the view is actually zoomed in. */
    document.body.classList.toggle('is-zoomed', state.zoom > 1.001);
    if (!els.stage.classList.contains('is-animating')) scheduleBubbles(120);
  }

  function clampPan() {
    const i = insets();
    const w = state.baseW * state.zoom;
    const h = state.baseH * state.zoom;
    const availW = i.vw - i.left - i.right;
    const availH = i.vh - i.top - i.bottom;

    if (w <= availW) state.tx = i.left + (availW - w) / 2;
    else state.tx = clamp(state.tx, i.vw - i.right - w, i.left);

    if (h <= availH) state.ty = i.top + (availH - h) / 2;
    else state.ty = clamp(state.ty, i.vh - i.bottom - h, i.top);
  }

  function centreOn(cx, cy, zoom, animate) {
    state.zoom = clamp(zoom, 1, MAX_ZOOM);
    fitBase();
    const centre = screenCentre();
    state.tx = centre.x - cx * state.baseW * state.zoom;
    state.ty = centre.y - cy * state.baseH * state.zoom;
    clampPan();
    if (animate) animateTransform();
    else apply();
  }

  let animTimer = 0;

  function animateTransform() {
    clearTimeout(animTimer);
    if (reduceMotion.matches) {
      els.stage.classList.remove('is-animating');
      apply();
      scheduleBubbles();
      return;
    }
    els.stage.classList.add('is-animating');
    apply();
    animTimer = setTimeout(() => {
      els.stage.classList.remove('is-animating');
      scheduleBubbles();
    }, 640);
  }

  function focusPin(pin, zoom, animate) {
    centreOn(pin.x, pin.y, zoom, animate);
    renderMarkers();
  }

  /* Open on the whole board: one pin zooms in, several fit their bounds. */
  function focusBoard(animate) {
    if (!state.pins.length) return;
    if (state.pins.length === 1) {
      focusPin(state.pins[0], 1.45, animate);
      return;
    }
    fitBase();
    const xs = state.pins.map((pin) => pin.x);
    const ys = state.pins.map((pin) => pin.y);
    const pad = 0.06;
    const minX = Math.max(0, Math.min(...xs) - pad);
    const maxX = Math.min(1, Math.max(...xs) + pad);
    const minY = Math.max(0, Math.min(...ys) - pad);
    const maxY = Math.min(1, Math.max(...ys) + pad);
    const i = insets();
    const availW = Math.max(80, i.vw - i.left - i.right);
    const availH = Math.max(80, i.vh - i.top - i.bottom);
    const zoom = clamp(
      Math.min(availW / Math.max(1, (maxX - minX) * state.baseW), availH / Math.max(1, (maxY - minY) * state.baseH)),
      1,
      1.6,
    );
    centreOn((minX + maxX) / 2, (minY + maxY) / 2, zoom, animate);
  }

  function relayout() {
    const centre = screenCentre();
    const cx = state.baseW ? (centre.x - state.tx) / (state.baseW * state.zoom) : 0.5;
    const cy = state.baseH ? (centre.y - state.ty) / (state.baseH * state.zoom) : 0.5;
    fitBase();
    const next = screenCentre();
    state.tx = next.x - cx * state.baseW * state.zoom;
    state.ty = next.y - cy * state.baseH * state.zoom;
    clampPan();
    apply();
  }

  function zoomAt(px, py, factor) {
    const next = clamp(state.zoom * factor, 1, MAX_ZOOM);
    if (Math.abs(next - state.zoom) < 0.0005) return;
    /* A wheel or pinch that is already at fit zooms in, which brings the zoom
       controls back; reveal them a beat later so the gesture feels untouched. */
    if (state.zoom <= 1.001 && next > state.zoom) nudgeZoomControls();
    const k = next / state.zoom;
    state.tx = px - (px - state.tx) * k;
    state.ty = py - (py - state.ty) * k;
    state.zoom = next;
    clampPan();
    apply();
  }

  /* ------------------------------------------------------------ zoom reveal --- */

  /* The zoom controls are hidden while the plan sits at fit. A pinch, wheel or
     key that starts to zoom from there peeks them in for a moment, after which
     the zoomed-in state itself keeps them on screen. */
  let zoomPeekTimer = 0;

  function scheduleZoomPeekEnd() {
    clearTimeout(zoomPeekTimer);
    zoomPeekTimer = setTimeout(
      () => {
        clearTimeout(zoomPeekTimer);
        zoomPeekTimer = 0;
        document.body.classList.remove('is-zoom-peek');
      },
      reduceMotion.matches ? 0 : 2200,
    );
  }

  function nudgeZoomControls() {
    document.body.classList.add('is-zoom-peek');
    scheduleZoomPeekEnd();
  }

  function endZoomPeek() {
    if (!zoomPeekTimer) return;
    clearTimeout(zoomPeekTimer);
    zoomPeekTimer = 0;
    document.body.classList.remove('is-zoom-peek');
  }

  function zoomFromCentre(factor) {
    const rect = els.viewport.getBoundingClientRect();
    const i = insets();
    const px = i.left + (rect.width - i.left - i.right) / 2;
    const py = i.top + (rect.height - i.top - i.bottom) / 2;
    const next = clamp(state.zoom * factor, 1, MAX_ZOOM);
    if (next <= 1 && state.zoom <= 1) nudgeZoomControls();
    const k = next / state.zoom;
    state.tx = px - (px - state.tx) * k;
    state.ty = py - (py - state.ty) * k;
    state.zoom = next;
    clampPan();
    animateTransform();
  }

  /* -------------------------------------------------------------- gestures --- */

  const pointers = new Map();
  let panStart = null;
  let moved = false;
  let pinch = null;
  let multi = false;
  const cursorState = {
    /* A pointer with a cursor (a mouse, a pen) knows where it is before it presses,
       so picking can preview straight away. A finger does not, so it waits for
       the press. Decided by input capability rather than screen width, because a
       tablet with a mouse should still get the hover preview. */
    coarse: window.matchMedia('(hover: none), (pointer: coarse)'),
    /* Where the cursor was last seen over the viewport, in client coords, so
       picking can preview at once on a device that has a cursor. */
    last: /** @type {{ x: number, y: number } | null} */ (null),
    /* True once a real mouse or pen event has been seen. A media query alone is
       not reliable — headless and remote browsers report a coarse pointer while
       still delivering mouse moves — so the preview trusts the events. */
    sawMouse: false,
  };

  /* With a mouse or pen there is no press to wait for: as soon as picking starts
     and whenever the cursor moves over the plan, preview the spot under it. A
     finger only previews while it is down (see onPointerDown). */
  function onHoverMove(event) {
    if (event.pointerType && event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
    cursorState.sawMouse = true;
    cursorState.last = { x: event.clientX, y: event.clientY };
    if (!state.picking || pointers.size) return;
    const point = normalisedAt(event.clientX, event.clientY);
    if (point) showAim(point);
    else hideAim();
  }

  function onPointerDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (event.target.closest('button, .pin, .zoom, .pickbar, .map-tool')) return;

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
      const [a, b] = [...pointers.values()];
      panStart = null;
      pinch = {
        dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        zoom: state.zoom,
        mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      };
      moved = true;
    }
  }

  function onPointerMove(event) {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    cursorState.last = { x: event.clientX, y: event.clientY };
    const rect = els.viewport.getBoundingClientRect();

    if (pointers.size === 1 && panStart) {
      const dx = event.clientX - panStart.x;
      const dy = event.clientY - panStart.y;
      if (Math.hypot(dx, dy) > 5) moved = true;
      if (moved) {
        /* A drag is a pan, not a placement: the aim marker would point at a
           spot that is scrolling away under it, so it steps aside. Small
           corrections inside DRAG_SLOP still preview, so a held finger can be
           aimed before it lifts. */
        if (!aimVisible || Math.hypot(dx, dy) > DRAG_SLOP) hideAim();
        state.tx = panStart.tx + dx;
        state.ty = panStart.ty + dy;
        clampPan();
        apply();
        if (state.picking && aimVisible && Math.hypot(dx, dy) <= DRAG_SLOP) {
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
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const target = clamp(pinch.zoom * (dist / pinch.dist), 1, MAX_ZOOM);
      if (state.zoom <= 1.001 && target > state.zoom) nudgeZoomControls();
      const k = target / state.zoom;
      const px = mid.x - rect.left;
      const py = mid.y - rect.top;
      state.tx = px - (px - state.tx) * k;
      state.ty = py - (py - state.ty) * k;
      state.tx += mid.x - pinch.mid.x;
      state.ty += mid.y - pinch.mid.y;
      state.zoom = target;
      pinch.mid = mid;
      clampPan();
      apply();
    }
  }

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

  function normalisedAt(clientX, clientY) {
    const rect = els.stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const x = (clientX - rect.left) / rect.width;
    const y = (clientY - rect.top) / rect.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return null;
    return { x, y };
  }

  /* A tap lands inside a pin's touch box or on the ink between walls; when
     snapping is on, nudge the point onto the nearest wall line so the pin
     records the wall the climber meant, not a pixel beside it. Off, or when no
     wall is within reach, the tap is used as it landed. */
  function snappedPoint(point) {
    if (!state.snap) return { ...point, snapped: false };
    const wall = nearestWallPoint(point.x, point.y, wallGrid);
    return wall ? { ...wall, snapped: true } : { ...point, snapped: false };
  }

  /* While picking, a held pointer keeps previewing its landing spot until it
     travels further than DRAG_SLOP, at which point it is clearly panning and
     the preview steps aside. */
  const DRAG_SLOP = 24;
  let aimVisible = false;

  /* While a finger or mouse is held down over the plan, show where the pin will
     land — the snapped point as a solid dot, and, when snapping actually moved
     it, the spot pressed as a faint ring joined to the dot. It is positioned
     directly rather than through renderMarkers(), so a drag costs one style
     write per move instead of rebuilding every marker. */
  function showAim(point) {
    const spot = snappedPoint(point);
    aimVisible = true;
    els.aim.hidden = false;
    els.aim.style.left = `${spot.x * 100}%`;
    els.aim.style.top = `${spot.y * 100}%`;
    els.aim.classList.toggle('is-snapped', spot.snapped);
    els.aimRaw.hidden = !spot.snapped;
    if (spot.snapped) {
      /* Screen-space offset back to the pressed spot, un-scaled by the zoom so
         the leader is a constant thickness however far the plan is zoomed. */
      const k = state.zoom || 1;
      const rawX = ((point.x - spot.x) * els.stage.clientWidth) / k;
      const rawY = ((point.y - spot.y) * els.stage.clientHeight) / k;
      const len = Math.hypot(rawX, rawY);
      const angle = (Math.atan2(rawY, rawX) * 180) / Math.PI;
      els.aim.style.setProperty('--aim-lead-len', `${len}px`);
      els.aim.style.setProperty('--aim-lead-angle', `${angle}deg`);
      els.aim.style.setProperty('--aim-raw-x', `${rawX}px`);
      els.aim.style.setProperty('--aim-raw-y', `${rawY}px`);
    }
  }

  function hideAim() {
    aimVisible = false;
    if (els.aim.hidden) return;
    els.aim.hidden = true;
    els.aim.classList.remove('is-snapped');
  }

  function handleTap(event) {
    if (event.target.closest('button, a, .pickbar, .zoom, .map-tool')) return;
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

  function onWheel(event) {
    event.preventDefault();
    const rect = els.viewport.getBoundingClientRect();
    const factor = Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0016));
    zoomAt(event.clientX - rect.left, event.clientY - rect.top, factor);
  }

  /* ----------------------------------------------------------------- render --- */

  function boardTitle() {
    const entry = currentCollection();
    if (entry) return entry.name;
    return state.pins.length ? 'Unsaved collection' : 'New collection';
  }

  function render() {
    /* Any redraw changes what the menu was opened over: close it first. */
    if (!els.cardMenu.hidden) closeCardMenu();
    renderMarkers();
    renderCard();
    const hasPins = state.pins.length > 0;
    const hasSelection = hasPins && state.selected !== null;
    /* One annotation note at a time: details, picking, composing, or — when
       nothing is selected — the current board and its add button. */
    const busy = state.picking || state.composing;
    els.card.hidden = !hasSelection || !state.details || busy;
    /* One of the two is always there while a pin is selected: the card, or the
       icon that brings it back. */
    els.cardShow.hidden = !hasSelection || state.details || busy;
    els.boardNote.hidden = hasSelection || busy;
    els.boardName.textContent = boardTitle();
    /* The chevron puts the whole card away; the icon brings it back whole. */
    els.cardHide.setAttribute('aria-label', 'Hide pin details');
    els.cardHide.title = 'Hide pin details';
    els.dropBtn.hidden = hasPins;
    els.boardAdd.hidden = !hasPins;
    els.addBtn.hidden = !hasPins;
    syncTidy();
    const canStep = hasSelection && state.pins.length > 1;
    els.prevPin.hidden = !canStep;
    els.nextPin.hidden = !canStep;
    els.problemsBtn.hidden = state.pins.length < 2;
    if (canStep) els.pinPos.textContent = `${state.selected + 1} / ${state.pins.length}`;
    els.cardDetails.hidden = state.cardView !== 'details';
    els.cardList.hidden = state.cardView !== 'list';
    const listing = state.cardView === 'list';
    els.problemsBtn.setAttribute('aria-pressed', String(listing));
    els.problemsBtn.setAttribute('aria-label', `All problems (${state.pins.length})`);
    els.problemsBtn.title = listing ? 'Back to pin details' : 'All problems';
    /* Move and Delete act on a spot: they drop out while picking or editing. */
    const menuAllowed = hasSelection && state.details && !listing && !busy;
    els.cardMenuBtn.hidden = !menuAllowed;
    els.editBtn.hidden = listing;
    els.moveBtn.hidden = listing;
    els.deleteBtn.hidden = listing;
    document.body.classList.toggle('is-picking', state.picking);
    els.pickbar.hidden = !state.picking || state.composing;

    if (state.cardView === 'list') renderProblems();
    els.markers.classList.toggle('markers--dense', state.pins.length > 8);

    if (state.pins.length > 1) {
      document.title = `${state.pins.length} pins — Works Pins`;
    } else if (hasSelection) {
      const pin = state.pins[state.selected];
      const area = cap(nearestArea(pin.x, pin.y));
      document.title = pin.caption ? `${pin.caption} — Works Pins` : `${area} — Works Pins`;
    } else {
      document.title = 'Works Pins — The Climbing Works';
    }

    updateChromeVar();
  }

  /* Marker rendering, bubble placement and the wall grid live in src/markers.mjs. */
  /*MARKERS*/

  function replayClass(el, name) {
    el.classList.remove(name);
    void el.offsetWidth;
    el.classList.add(name);
  }

  function renderCard() {
    if (state.selected === null) return;
    const pin = state.pins[state.selected];
    if (!pin) return;

    const colour = colourFor(pin.colour);
    const look = lookFor(colour);
    const area = cap(nearestArea(pin.x, pin.y));
    const list = state.cardView === 'list';
    const title = list ? boardTitle() : pin.number ? `${look.label} ${pin.number}` : look.label;
    const where = list ? `${state.pins.length} pins in this collection` : area;
    const caption = pin.caption || '';
    const swapped = els.cardTitle.textContent !== title || els.cardArea.textContent !== where;
    const noted = els.cardNote.textContent !== caption;

    els.cardDisc.style.setProperty('--pin-bg', look.bg);
    els.cardTitle.textContent = title;
    els.cardArea.textContent = where;
    els.cardNote.textContent = caption;
    els.cardNote.hidden = !caption;
    if (swapped) replayClass(els.cardNames, 'is-swapping');
    if (noted && caption) replayClass(els.cardNote, 'is-swapping');
    resetDelete();
  }

  /* -------------------------------------------------------------- selection --- */

  /* The pin the user just picked: it keeps its pulse through the redraws that
     finish a selection step, then settles back on later renders. */
  let pulsedPin = null;

  /* Selecting a pin does not bring the card back: once it has been collapsed it
     stays out of the way, and only the Details button reopens it. The selection
     ring and the counter still follow the tap, so the board answers on its own. */
  function selectPin(index, { focus = false } = {}) {
    if (!state.pins[index]) return;
    if (state.selected !== index) {
      const pulsed = state.pins[index];
      pulsedPin = pulsed;
      queueMicrotask(() => {
        if (pulsedPin === pulsed) pulsedPin = null;
      });
    }
    state.selected = index;
    state.cardView = 'details';
    writeHash(state.pins);
    render();
    if (focus) focusPin(state.pins[index], Math.max(state.zoom, 1.9), true);
  }

  /* Walk the board from the card without opening the Problems list. */
  function stepPin(delta) {
    if (state.pins.length < 2 || state.selected === null) return;
    const next = (state.selected + delta + state.pins.length) % state.pins.length;
    selectPin(next);
    focusPin(state.pins[next], Math.max(state.zoom, 1.2), true);
  }

  /* Undo / redo history lives in src/history.mjs. */
  /*HISTORY*/

  /* The card's header menu holds the occasional pin actions (Delete, Move,
     Edit) so they no longer need a permanent footer row. */
  function closeCardMenu({ focus = false } = {}) {
    const wasOpen = !els.cardMenu.hidden;
    els.cardMenu.hidden = true;
    els.cardMenuBtn.setAttribute('aria-expanded', 'false');
    if (wasOpen) resetDelete();
    if (focus && wasOpen) els.cardMenuBtn.focus({ preventScroll: true });
  }

  function toggleCardMenu() {
    const opening = els.cardMenu.hidden;
    closeCardMenu();
    if (!opening) return;
    els.cardMenu.hidden = false;
    els.cardMenuBtn.setAttribute('aria-expanded', 'true');
  }

  let deleteArmed = false;
  let deleteTimer = 0;

  function resetDelete() {
    deleteArmed = false;
    clearTimeout(deleteTimer);
    els.deleteBtn.textContent = 'Delete';
    els.deleteBtn.classList.remove('is-armed');
  }

  function deleteSelected() {
    if (state.selected === null) return;
    if (!deleteArmed) {
      deleteArmed = true;
      els.deleteBtn.textContent = 'Delete?';
      els.deleteBtn.classList.add('is-armed');
      deleteTimer = setTimeout(resetDelete, 4000);
      return;
    }
    resetDelete();
    closeCardMenu();
    const index = state.selected;
    const removed = state.pins[index];
    if (!removed) return;
    commit(`delete of ${lookFor(colourFor(removed.colour)).label}${removed.number ? ` ${removed.number}` : ''}`);
    state.pins.splice(index, 1);
    state.selected = state.pins.length ? Math.min(index, state.pins.length - 1) : null;
    writeHash(state.pins);
    saveCurrentCollection();
    render();
    relayout();
    if (!state.pins.length) {
      endZoomPeek();
      centreOn(0.5, 0.5, 1, true);
      els.dropBtn.focus({ preventScroll: true });
    }
    toast('Pin deleted — Undo (or Ctrl+Z) brings it back', {
      label: 'Undo',
      run: () => {
        undo();
      },
    });
  }

  function renderProblems() {
    const frag = document.createDocumentFragment();
    state.pins.forEach((pin, index) => {
      const look = lookFor(colourFor(pin.colour));
      const area = cap(nearestArea(pin.x, pin.y));
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `problem${index === state.selected ? ' is-selected' : ''}`;

      const disc = document.createElement('span');
      disc.className = 'problem__disc';
      disc.style.setProperty('--pin-bg', look.bg);

      const body = document.createElement('span');
      body.className = 'problem__body';
      const title = document.createElement('span');
      title.className = 'problem__title';
      title.textContent = pin.number ? `${look.label} ${pin.number}` : look.label;
      const areaEl = document.createElement('span');
      areaEl.className = 'problem__area';
      areaEl.textContent = area;
      body.append(title, areaEl);

      button.append(disc, body);

      button.addEventListener('click', () => selectPin(index, { focus: true }));
      item.append(button);
      frag.append(item);
    });
    els.problemList.replaceChildren(frag);
  }

  /* Let go of the selected pin: the ring goes, the link forgets the selection,
     and a card that was open goes with it. */
  function clearSelection() {
    if (state.selected === null) return;
    closeCardMenu();
    state.selected = null;
    state.cardView = 'details';
    writeHash(state.pins);
    render();
    if (state.zoom < 1.001) relayout();
  }

  function openProblems() {
    if (state.pins.length < 2) return;
    state.cardView = 'list';
    state.details = true;
    render();
    els.problemsBtn.focus({ preventScroll: true });
  }

  function closeProblems() {
    if (state.cardView !== 'list') return;
    state.cardView = 'details';
    render();
    els.problemsBtn.focus({ preventScroll: true });
  }

  /* The pin counter doubles as the problems-list toggle. */
  function toggleProblems() {
    if (state.pins.length < 2) return;
    if (state.cardView === 'list') closeProblems();
    else openProblems();
  }

  /* Collections, Save & share and file import/export live in src/collections-ui.mjs. */
  /*COLLECTIONS*/

  /* Composer, picking and pin actions live in src/composer.mjs. */
  /*COMPOSER*/

  /* The card has just two modes on a phone - whole, or tucked away behind its
     bottom-left icon - so there is no intermediate summary that looks almost
     the same as the open card. */
  function setDetails(visible) {
    state.details = Boolean(visible);
    if (state.details) state.cardView = 'details';
    saveDetails();
    render();
    // At fit, let the plan reclaim the space; when zoomed in, leave the view alone.
    if (state.zoom < 1.001) relayout();
    const next = state.details ? els.cardHide : els.cardShow;
    next.focus({ preventScroll: true });
  }

  function setLabels(visible) {
    state.labels = Boolean(visible);
    els.stage.classList.toggle('labels-off', !state.labels);
    /* The button names the action, so its label flips with the state. */
    const label = state.labels ? 'Hide Places' : 'Show Places';
    els.labelsBtn.setAttribute('aria-pressed', String(state.labels));
    els.labelsBtn.setAttribute('aria-label', label);
    els.labelsBtn.title = label;
    els.labelsText.textContent = label;
    try {
      localStorage.setItem(LABELS_KEY, state.labels ? '1' : '0');
    } catch {
      /* storage may be unavailable */
    }
  }

  /* Snapping pulls a picked spot onto the nearest wall. It is on by default —
     the plan is all walls, and most spots belong on one — but a pin can also
     mark open floor, so it turns off and the choice is remembered. */
  function setSnap(on) {
    state.snap = Boolean(on);
    const label = state.snap ? 'Snap to walls: on' : 'Snap to walls: off';
    els.snapBtn.setAttribute('aria-pressed', String(state.snap));
    els.snapBtn.setAttribute('aria-label', label);
    els.snapBtn.title = label;
    els.snapText.textContent = state.snap ? 'Snap on' : 'Snap off';
    if (state.picking) els.pickText.textContent = pickMessage(state.moving);
    try {
      localStorage.setItem(SNAP_KEY, state.snap ? '1' : '0');
    } catch {
      /* storage may be unavailable */
    }
  }

  /* Whether the user left the card open survives a reload: someone who works on
     a clean map should not have to put it away again on every visit. */
  function loadDetails() {
    try {
      return localStorage.getItem(CARD_KEY) !== '0';
    } catch {
      return true;
    }
  }

  function saveDetails() {
    try {
      localStorage.setItem(CARD_KEY, state.details ? '1' : '0');
    } catch {
      /* storage may be unavailable */
    }
  }

  function loadSnap() {
    try {
      return localStorage.getItem(SNAP_KEY) !== '0';
    } catch {
      return true;
    }
  }

  /* Pin display: full pins, dots, or tiny numbered dots — one button cycles
     through them, naming the mode it is on. */
  const MODE_KEY = 'pinboard.pins.v1';
  const PIN_MODES = ['pin', 'dot', 'tiny'];
  const PIN_MODE_ICONS = {
    pin: '<path d="M12 21s7-6.4 7-11a7 7 0 1 0-14 0c0 4.6 7 11 7 11Z"/><circle cx="12" cy="10" r="2.4"/>',
    dot: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
    tiny: '<circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none"/>',
  };
  const PIN_MODE_LABELS = { pin: 'Full pins', dot: 'Dots', tiny: 'Tiny pins' };

  function loadPinMode() {
    try {
      const mode = localStorage.getItem(MODE_KEY);
      return mode === 'dot' || mode === 'tiny' ? mode : 'pin';
    } catch {
      return 'pin';
    }
  }

  /* Tidy only makes sense while markers show their full arrows; it sits first in
     the rail so showing or hiding it grows away from the anchored tools. */
  function syncTidy() {
    els.tidyBtn.hidden = state.pins.length < 2 || state.pinMode !== 'pin';
  }

  function applyPinMode() {
    els.markers.classList.toggle('markers--dots', state.pinMode === 'dot');
    els.markers.classList.toggle('markers--tiny', state.pinMode === 'tiny');
    syncTidy();
    const label = `Pin size: ${PIN_MODE_LABELS[state.pinMode]}`;
    els.pinSizeBtn.setAttribute('aria-label', label);
    els.pinSizeBtn.title = label;
    els.pinSizeBtn.dataset.mode = state.pinMode;
    els.pinSizeText.textContent = PIN_MODE_LABELS[state.pinMode];
    const icon = els.pinSizeBtn.querySelector('svg');
    if (icon) icon.innerHTML = PIN_MODE_ICONS[state.pinMode];
  }

  function setPinMode(mode) {
    if (!PIN_MODES.includes(mode) || mode === state.pinMode) return;
    state.pinMode = mode;
    applyPinMode();
    if (mode === 'pin') placeBubbles();
    else resetBubbleStyles();
    try {
      localStorage.setItem(MODE_KEY, mode);
    } catch {
      /* storage may be unavailable */
    }
  }

  function cyclePinMode() {
    const next = PIN_MODES[(PIN_MODES.indexOf(state.pinMode) + 1) % PIN_MODES.length];
    setPinMode(next);
  }

  function loadLabels() {
    try {
      return localStorage.getItem(LABELS_KEY) !== '0';
    } catch {
      return true;
    }
  }

  let toastTimer = 0;
  let toastUndo = null;

  function hideToast() {
    els.toast.classList.remove('is-on');
    els.toastAction.hidden = true;
    els.toastAction.textContent = '';
    toastUndo = null;
  }

  function toast(message, undo = null) {
    /* A failed save must not disappear under the next cheerful message. */
    const suffix = saveProblem && !/sav(?:e|ed|ing)/i.test(message) ? ' · Not saved' : '';
    els.toastText.textContent = `${message}${suffix}`;
    toastUndo = undo;
    els.toastAction.hidden = !undo;
    els.toastAction.textContent = undo ? undo.label : '';
    els.toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, undo ? 6000 : 2800);
  }

  /* ------------------------------------------------------------------ boot --- */

  function bind() {
    els.dropBtn.addEventListener('click', () => startPicking());
    els.boardAdd.addEventListener('click', () => startPicking());
    els.addBtn.addEventListener('click', () => startPicking());
    els.tidyBtn.addEventListener('click', tidyMarkers);
    els.pickCancel.addEventListener('click', () => {
      stopPicking();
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

    els.savedBtn.addEventListener('click', openCollections);
    els.collectionsUndo.addEventListener('click', undoDeleteCollection);
    for (const button of document.querySelectorAll('[data-collections-close]')) {
      button.addEventListener('click', () => els.collections.close());
    }
    els.collections.addEventListener('click', (event) => {
      if (event.target === els.collections) els.collections.close();
    });
    els.collections.addEventListener('close', () => {
      renameId = null;
      openMenuId = null;
      deleteArmedId = null;
      clearCollectionsUndo();
      els.newCollectionForm.hidden = true;
      els.newCollectionName.value = '';
    });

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

    els.toastAction.addEventListener('click', () => {
      if (!toastUndo) return;
      const undo = toastUndo;
      hideToast();
      undo.run();
    });

    els.cardHide.addEventListener('click', () => {
      closeCardMenu();
      setDetails(false);
    });
    els.cardShow.addEventListener('click', () => setDetails(true));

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

    els.pinForm.addEventListener('submit', submitPin);
    els.colourChip.addEventListener('click', () => toggleMetaPopover('colour'));
    els.numberChip.addEventListener('click', () => toggleMetaPopover('number'));
    els.caption.addEventListener('focus', () => closeMetaPopover());
    els.composer.addEventListener('cancel', (event) => {
      if (els.colourPicker.hidden && els.numberEditor.hidden) return;
      event.preventDefault();
      const chip = els.colourPicker.hidden ? els.numberChip : els.colourChip;
      closeMetaPopover({ focus: chip });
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
        state.draft.number = found || state.draft.numberBase;
        state.draft.numberDetected = Boolean(found);
        els.number.value = state.draft.number;
        updateNumberHint();
        renderMarkers();
      }
    });
    els.number.addEventListener('input', () => setNumber(els.number.value));
    for (const button of document.querySelectorAll('#composer [data-close]')) {
      button.addEventListener('click', () => els.composer.close());
    }
    els.composer.addEventListener('close', resetComposer);
    els.composer.addEventListener('click', (event) => {
      if (event.target !== els.composer) return;
      // A tap that opened the sheet can still deliver its click to the backdrop.
      if (performance.now() - openedAt < 450) return;
      els.composer.close();
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !els.cardMenu.hidden) {
        closeCardMenu({ focus: true });
        return;
      }
      if (event.key === 'Escape' && state.picking && !els.composer.open) {
        stopPicking();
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
      const typing = event.target.closest?.('input, textarea, [contenteditable="true"]');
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
      if (els.composer.open || els.collections.open || els.pinForm.contains(event.target)) return;
      if (document.activeElement !== els.viewport && event.target !== els.viewport) return;

      const step = event.shiftKey ? 120 : 44;
      if (event.key === 'ArrowLeft') {
        state.tx += step;
        clampPan();
        apply();
        event.preventDefault();
      } else if (event.key === 'ArrowRight') {
        state.tx -= step;
        clampPan();
        apply();
        event.preventDefault();
      } else if (event.key === 'ArrowUp') {
        state.ty += step;
        clampPan();
        apply();
        event.preventDefault();
      } else if (event.key === 'ArrowDown') {
        state.ty -= step;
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
        const centre = screenCentre();
        const point = {
          x: (centre.x - state.tx) / (state.baseW * state.zoom),
          y: (centre.y - state.ty) / (state.baseH * state.zoom),
        };
        if (point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1) {
          const spot = snappedPoint(point);
          openComposer(spot.x, spot.y, null, spot.snapped);
          event.preventDefault();
        }
      }
    });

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

    window.addEventListener('storage', (event) => {
      if (event.key !== COLLECTIONS_KEY && event.key !== null) return;
      syncFromOtherTab();
    });

    window.addEventListener('hashchange', () => {
      /* Undo and redo write the link themselves; their own hashchange must not
         be mistaken for someone pasting a new board in. */
      if (restoring) return;
      remotePending = false;
      // A new link supersedes whatever was half-written in the composer.
      if (els.composer.open) els.composer.close();
      if (els.collections.open) els.collections.close();
      state.cardView = 'details';

      const next = readBoard(location.hash);
      if (!next.length) {
        if (!state.pins.length) return;
        clearHistory();
        state.pins = [];
        state.selected = null;
        state.draft = null;
        render();
        relayout();
        return;
      }
      const nextSelected = readSelected(location.hash, next.length);
      if (boardHash(next, nextSelected) === boardHash(state.pins, state.selected)) return;

      clearHistory();
      /* A link is somebody else's board: it arrives as a collection of its own
         unless we already hold that board. */
      adoptHashBoard(next, nextSelected);
      state.draft = null;
      state.moving = false;
      state.editingIndex = null;
      state.details = true;
      render();
      fitBase();
      focusBoard(true);
    });
  }

  function updateChromeVar() {
    const height = mobileQuery.matches ? chromeHeight() : 0;
    document.documentElement.style.setProperty('--chrome-h', `${height}px`);
  }

  function boot() {
    populateColours();
    setLabels(loadLabels());
    setSnap(loadSnap());
    state.details = loadDetails();
    state.pinMode = loadPinMode();
    bind();
    applyPinMode();
    wallGrid = buildWalls();
    refreshUndoControls();

    /* The board comes from the link when there is one, and from the collection
       last open when there is not. Either way a collection ends up current, so
       the next edit has somewhere to save. */
    const board = readBoard(location.hash);
    if (board.length) {
      adoptHashBoard(board, readSelected(location.hash, board.length));
    } else {
      const store = readCollections();
      const current = collectionById(store, store.current);
      if (current) {
        state.collectionId = current.id;
        state.pins = current.pins.map((pin) => ({ ...pin }));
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
    navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }).catch(() => {
      /* Offline is an extra: a browser that refuses the worker still has the page. */
    });
  }

  boot();
  installHostShell();
})();
