(() => {
  'use strict';

  /* The pure board logic (codec, colours, note parsing) and the collection
     store are inlined at build time — edit src/board.mjs and src/store.mjs,
     not this copy. */
  /*BOARD*/
  /*STORE*/

  /* ------------------------------------------------------------- constants --- */

  /* The map size and the area-label anchors are generated from src/map.svg by
     build.mjs. Edit the drawing, not this block. */
  const MAP = /*MAP_DIMS*/;
  const AREAS = /*AREAS_TABLE*/;
  const MAX_ZOOM = 6;
  const LABELS_KEY = 'pinboard.labels.v1';
  const SNAP_KEY = 'pinboard.snap.v1';
  const CARD_KEY = 'pinboard.card.v1';

  const TAG_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 4.5h8l7 7-8 8-7-7v-8Z"/><circle cx="8.5" cy="8.5" r="1.2"/></svg>';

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
    cardTitle: $('spotTitle'),
    cardArea: $('spotArea'),
    cardNote: $('spotCaption'),
    boardNote: $('boardNote'),
    boardName: $('boardName'),
    boardAdd: $('boardAdd'),
    dropBtn: $('dropBtn'),
    addBtn: $('addBtn'),
    tidyBtn: $('tidyBtn'),
    shareBtn: $('shareBtn'),
    shareBtnText: $('shareBtnText'),
    shareBtnIcon: $('shareBtnIcon'),
    editBtn: $('editBtn'),
    removeBtn: $('removeBtn'),
    problemsBtn: $('problemsBtn'),
    cardDetails: $('cardDetails'),
    cardNames: document.querySelector('.card__names'),
    cardList: $('cardList'),
    cardActionsSep: $('cardActionsSep'),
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
    startAgainBtn: $('startAgainBtn'),
    startAgainAsk: $('startAgainAsk'),
    startAgainText: $('startAgainText'),
    startAgainCancel: $('startAgainCancel'),
    startAgainYes: $('startAgainYes'),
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
  /* A pointer with a cursor (a mouse, a pen) knows where it is before it presses,
     so picking can preview straight away. A finger does not, so it waits for
     the press. Decided by input capability rather than screen width, because a
     tablet with a mouse should still get the hover preview. */
  const coarsePointer = window.matchMedia('(hover: none), (pointer: coarse)');
  /* Reduced motion cuts the map's travel and the marker settle wait, not just
     the CSS transitions. */
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  const state = {
    pins: [],         // [{ x, y, colour, number, caption }]
    selected: null,   // index into pins
    collectionId: null,       // the saved collection this tab is editing
    pendingCollectionName: '', // name to use if a full list stopped a link being saved
    detached: null,           // { id, print } for a collection another tab deleted
    draft: null,      // { x, y, colour, picked } while the composer is open
    composing: false, // the annotation panel is showing the composer
    picking: false,
    zoom: 1,
    tx: 0,
    ty: 0,
    baseW: 0,
    baseH: 0,
    labels: true,
    details: true,
    /* On a phone the card opens as a summary line; this is the "more" step. */
    cardFull: false,
    snap: true,
    cardView: 'details',
    pinMode: 'pin',
    editing: false,
    editingIndex: null,
  };

  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const SMALL_WORDS = new Set(['of', 'the', 'and', 'a', 'an', 'in', 'on']);
  const cap = (s) => s
    .split(' ')
    .map((word, index) => (index > 0 && SMALL_WORDS.has(word))
      ? word
      : word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');

  /* --------------------------------------------------------------- helpers --- */

  function lookFor(colour) {
    if (!colour) return { bg: 'var(--ink-soft)', ink: 'var(--surface)', label: OFF_PISTE };
    return {
      bg: colour.colours.length > 1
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

  function urlFor(pins) {
    return `${baseUrl()}${boardHash(pins, state.selected)}`;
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
    const zoom = clamp(Math.min(
      availW / Math.max(1, (maxX - minX) * state.baseW),
      availH / Math.max(1, (maxY - minY) * state.baseH),
    ), 1, 1.6);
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
    zoomPeekTimer = setTimeout(() => {
      clearTimeout(zoomPeekTimer);
      zoomPeekTimer = 0;
      document.body.classList.remove('is-zoom-peek');
    }, reduceMotion.matches ? 0 : 2200);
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
  /* Where the cursor was last seen over the viewport, in client coords, so
     picking can preview at once on a device that has a cursor. */
  let lastCursor = null;
  /* True once a real mouse or pen event has been seen. A media query alone is
     not reliable — headless and remote browsers report a coarse pointer while
     still delivering mouse moves — so the preview trusts the events. */
  let sawMouse = false;

  /* With a mouse or pen there is no press to wait for: as soon as picking starts
     and whenever the cursor moves over the plan, preview the spot under it. A
     finger only previews while it is down (see onPointerDown). */
  function onHoverMove(event) {
    if (event.pointerType && event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
    sawMouse = true;
    lastCursor = { x: event.clientX, y: event.clientY };
    if (!state.picking || pointers.size) return;
    const point = normalisedAt(event.clientX, event.clientY);
    if (point) showAim(point); else hideAim();
  }

  function previewAtCursor() {
    if (!state.picking || pointers.size) return;
    /* A touch screen has no resting cursor, so entering picking shows nothing
       until it is pressed. Ask whether a cursor has actually been seen rather
       than trusting a media query: a headless or remote browser can report the
       pointer as coarse while still sending real mouse moves. */
    if (coarsePointer.matches && !sawMouse) return;
    /* The cursor is usually known from the last move over the plan. A mouse that
       has not been over it yet still deserves a preview, so fall back to the
       middle of the visible plan rather than leaving the board bare. */
    const at = lastCursor ? normalisedAt(lastCursor.x, lastCursor.y) : null;
    const point = at || (() => {
      const centre = screenCentre();
      if (!state.baseW || !state.baseH) return null;
      const x = (centre.x - state.tx) / (state.baseW * state.zoom);
      const y = (centre.y - state.ty) / (state.baseH * state.zoom);
      return x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { x, y } : null;
    })();
    if (point) showAim(point); else hideAim();
  }

  function onPointerDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (event.target.closest('button, .pin, .zoom, .pickbar, .map-tool')) return;

    if (event.pointerType === 'mouse' || event.pointerType === 'pen') {
      sawMouse = true;
      lastCursor = { x: event.clientX, y: event.clientY };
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
    lastCursor = { x: event.clientX, y: event.clientY };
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
        if (point) showAim(point); else hideAim();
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
    const wall = nearestWallPoint(point.x, point.y);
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
    openComposer(spot.x, spot.y, state.editing ? state.pins[state.editingIndex] : null, spot.snapped);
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
    return state.pins.length ? 'Unsaved board' : 'New board';
  }

  function render() {
    renderMarkers();
    renderCard();
    const hasPins = state.pins.length > 0;
    const hasSelection = hasPins && state.selected !== null;
    /* One annotation note at a time: details, picking, composing, or — when
       nothing is selected — the current board and its add button. */
    const busy = state.picking || state.composing;
    const peek = hasSelection && cardPeek();
    els.card.classList.toggle('card--peek', peek);
    els.card.hidden = !hasSelection || !state.details || busy;
    /* One of the two is always there while a pin is selected: the card, or the
       icon that brings it back. */
    els.cardShow.hidden = !hasSelection || state.details || busy;
    els.boardNote.hidden = hasSelection || busy;
    els.boardName.textContent = boardTitle();
    /* In the summary the chevron opens the body; once open it puts the card
       away, which is where the panel used to go from. */
    const chevron = peek ? 'Show pin details' : 'Hide pin details';
    els.cardHide.setAttribute('aria-label', chevron);
    els.cardHide.title = chevron;
    els.dropBtn.hidden = hasPins;
    els.boardAdd.hidden = !hasPins;
    els.addBtn.hidden = !hasPins;
    els.tidyBtn.hidden = state.pins.length < 2;
    /* Clearing is only meaningful with something on the board. */
    els.startAgainBtn.disabled = !hasPins;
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
    /* The share row is shared by both views; the pin-only controls are not. */
    /* The list is about the board, not one pin: editing and removing drop out. */
    els.editBtn.hidden = listing;
    els.removeBtn.hidden = listing;
    els.cardActionsSep.hidden = listing;
    document.body.classList.toggle('is-picking', state.picking);
    els.pickbar.hidden = !state.picking || state.composing;

    if (state.cardView === 'list') renderProblems();
    els.markers.classList.toggle('markers--dense', state.pins.length > 8);

    if (state.pins.length > 1) {
      document.title = `${state.pins.length} pins — Pinboard`;
    } else if (hasSelection) {
      const pin = state.pins[state.selected];
      const area = cap(nearestArea(pin.x, pin.y));
      document.title = pin.caption
        ? `${pin.caption} — Pinboard`
        : `${area} — Pinboard`;
    } else {
      document.title = 'Pinboard — The Climbing Works';
    }

    updateChromeVar();
  }

  function renderMarkers() {
    const frag = document.createDocumentFragment();
    const built = [];
    state.pins.forEach((pin, index) => {
      const el = buildPin(pin, { draft: false, index });
      el.__pin = pin;
      built.push(el);
      frag.append(el);
    });
    let draftEl = null;
    if (state.draft) {
      draftEl = buildPin({
        x: state.draft.x,
        y: state.draft.y,
        colour: state.draft.colour,
        number: state.draft.number,
      }, { draft: true });
      frag.append(draftEl);
    }
    els.markers.replaceChildren(frag);

    /* Put every remembered marker back before the next paint. Rebuilding the
       nodes is unavoidable (selection changes classes), but this way a pin's
       bubble never flickers to its default spot first. Dots/tiny modes use
       their own CSS, so only full pins carry the inline offsets. */
    if (state.pinMode === 'pin') {
      for (const el of built) {
        const spot = bubbleSpots.get(el.__pin);
        if (spot) applySpot(el, spot);
      }
      /* Give the draft preview a normal spot too, so its stem meets the head
         at any head size. */
      if (draftEl) applySpot(draftEl, { angle: 0, scale: 1 });
      /* Position every marker that lacks a spot before the next paint, so a new
         or edited pin never flashes at its default spot first. placeBubbles
         re-checks the remembered spots and only moves what it has to. */
      placeBubbles();
    }
  }

  function buildPin(pin, { draft, index }) {
    const look = lookFor(colourFor(pin.colour));
    const area = cap(nearestArea(pin.x, pin.y));
    const number = pin.number || '';
    const selected = !draft && index === state.selected;
    const el = document.createElement(draft ? 'span' : 'button');
    el.className = 'pin' + (draft ? ' pin--draft' : '');
    if (!draft) {
      el.type = 'button';
      if (selected) el.classList.add('is-selected');
      el.setAttribute(
        'aria-label',
        `${look.label}${number ? ` ${number}` : ''} pin at ${area}${selected ? ', selected' : ''}.`,
      );
      el.addEventListener('click', (event) => {
        event.stopPropagation();
        if (state.picking) return; // pins are not targets while a spot is being chosen
        selectPin(index, { focus: true });
      });
    } else {
      el.setAttribute('aria-hidden', 'true');
    }

    el.style.left = `${pin.x * 100}%`;
    el.style.top = `${pin.y * 100}%`;
    el.style.setProperty('--pin-bg', look.bg);
    el.style.setProperty('--pin-ink', look.ink);

    const bubble = document.createElement('span');
    bubble.className = 'pin__bubble';
    if (number) {
      const digits = document.createElement('span');
      digits.className = 'pin__num';
      digits.textContent = number;
      bubble.append(digits);
    } else {
      bubble.innerHTML = TAG_SVG;
    }

    const stem = document.createElement('span');
    stem.className = 'pin__stem';

    const dot = document.createElement('span');
    dot.className = 'pin__dot';

    el.append(bubble, stem, dot);

    return el;
  }

  /* ---------------------------------------------------- wall-aware markers --- */

  /* The plan has no furniture or decoration: every <path> is a wall or room
     outline, every <text> is an area label. So the walls are exactly the paths,
     and their centre lines can be lifted once at boot to keep the floating
     marker bubbles clear of the ink. */
  const WALL_GAP = 24;      // preferred clear px between a bubble's edge and the ink
  const WALL_CELLS = 16;    // wall spatial-grid resolution
  const DOT_CLEAR = 12;     // clear px kept between a bubble and a pin's exact spot
  /* A fine enough grid that a clear slot between two samples is not missed:
     angles every 10° (0, ±10, … 180) and leaders from 0.8x to 1.4x. */
  const BUBBLE_ANGLES = (() => {
    const list = [0];
    for (let deg = 10; deg <= 180; deg += 10) list.push(deg, -deg);
    return list;
  })();
  const BUBBLE_SCALES = [0.8, 0.85, 0.9, 0.95, 1, 1.05, 1.1, 1.15, 1.2, 1.25, 1.3, 1.35, 1.4]
    .sort((a, b) => Math.abs(a - 1) - Math.abs(b - 1));

  let wallGrid;             // { n, cells: Map<"i,j", [[ax,ay,bx,by], …]> }
  let bubblesTimer = 0;
  /* A chosen marker spot is remembered per pin as an angle and leader scale,
     so a re-render or a selection change can reapply it exactly — and so a
     marker only moves when it actually has to. */
  let bubbleSpots = new WeakMap();
  let spotOrder = 0;

  /* Parse the plan's own translate/rotate rather than getCTM(), so the wall
     grid is identical in every engine (getCTM can differ subtly across
     browsers, e.g. whether it folds in ancestor CSS transforms). */
  const numRe = /-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?/g;
  const numsOf = (s) => (s.match(numRe) || []).map(Number);

  function mulMat(a, b) {
    return {
      a: a.a * b.a + a.c * b.b,
      b: a.b * b.a + a.d * b.b,
      c: a.a * b.c + a.c * b.d,
      d: a.b * b.c + a.d * b.d,
      e: a.a * b.e + a.c * b.f + a.e,
      f: a.b * b.e + a.d * b.f + a.f,
    };
  }

  function parseTransform(t) {
    let m = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
    for (const [, kind, argText] of t.matchAll(/(translate|rotate|scale|matrix)\(([^)]*)\)/g)) {
      const n = numsOf(argText);
      if (kind === 'translate') {
        m = mulMat(m, { a: 1, b: 0, c: 0, d: 1, e: n[0], f: n[1] });
      } else if (kind === 'rotate') {
        const ang = (n[0] * Math.PI) / 180;
        const cos = Math.cos(ang);
        const sin = Math.sin(ang);
        m = mulMat(m, mulMat(
          mulMat({ a: 1, b: 0, c: 0, d: 1, e: n[1], f: n[2] },
            { a: cos, b: sin, c: -sin, d: cos, e: 0, f: 0 }),
          { a: 1, b: 0, c: 0, d: 1, e: -n[1], f: -n[2] },
        ));
      } else if (kind === 'scale') {
        m = mulMat(m, { a: n[0], b: 0, c: 0, d: n.length > 1 ? n[1] : n[0], e: 0, f: 0 });
      } else if (kind === 'matrix') {
        m = mulMat(m, { a: n[0], b: n[1], c: n[2], d: n[3], e: n[4], f: n[5] });
      }
    }
    return m;
  }

  function buildWalls() {
    const svg = document.querySelector('#plan svg');
    if (!svg) return null;
    const vb = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    const vx = vb[0] || 0;
    const vy = vb[1] || 0;
    const vw = vb[2];
    const vh = vb[3];
    if (!vw || !vh) return null;

    const n = WALL_CELLS;
    const cells = new Map();
    let count = 0;

    const add = (ax, ay, bx, by) => {
      const seg = [ax, ay, bx, by];
      const i0 = Math.max(0, Math.floor(Math.min(ax, bx) * n));
      const i1 = Math.min(n - 1, Math.floor(Math.max(ax, bx) * n));
      const j0 = Math.max(0, Math.floor(Math.min(ay, by) * n));
      const j1 = Math.min(n - 1, Math.floor(Math.max(ay, by) * n));
      for (let i = i0; i <= i1; i += 1) {
        for (let j = j0; j <= j1; j += 1) {
          const key = `${i},${j}`;
          const list = cells.get(key);
          if (list) list.push(seg); else cells.set(key, [seg]);
        }
      }
      count += 1;
    };

    for (const path of svg.querySelectorAll('path')) {
      const host = path.closest('g[transform]');
      const m = host ? parseTransform(host.getAttribute('transform')) : { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
      const at = (x, y) => [
        (m.a * x + m.c * y + m.e - vx) / vw,
        (m.b * x + m.d * y + m.f - vy) / vh,
      ];

      let from = null;
      for (const [, cmd, args] of (path.getAttribute('d') || '').matchAll(/([MC])([^MC]*)/g)) {
        const n = numsOf(args);
        if (cmd === 'M') {
          from = [n[0], n[1]];
        } else if (from) {
          for (let i = 0; i + 5 < n.length; i += 6) {
            const to = [n[i + 4], n[i + 5]];
            const a = at(from[0], from[1]);
            const b = at(to[0], to[1]);
            add(a[0], a[1], b[0], b[1]);
            from = to;
          }
        }
      }
    }

    return count ? { n, cells } : null;
  }

  function segmentDistance(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }

  function wallDistance(cx, cy, radius, stage) {
    if (!wallGrid) return Infinity;
    const n = wallGrid.n;
    /* Measure from the ink's edge, not the centre line: the stroke is 2 map
       units wide, so its half-width grows as the plan is zoomed. */
    const inkHalf = stage.width / MAP.w;
    const reach = radius + inkHalf + WALL_GAP;
    const mx = reach / stage.width;
    const my = reach / stage.height;
    const nx = (cx - stage.left) / stage.width;
    const ny = (cy - stage.top) / stage.height;

    const i0 = Math.max(0, Math.floor((nx - mx) * n));
    const i1 = Math.min(n - 1, Math.floor((nx + mx) * n));
    const j0 = Math.max(0, Math.floor((ny - my) * n));
    const j1 = Math.min(n - 1, Math.floor((ny + my) * n));

    const seen = new Set();
    let nearest = Infinity;
    for (let i = i0; i <= i1; i += 1) {
      for (let j = j0; j <= j1; j += 1) {
        const list = wallGrid.cells.get(`${i},${j}`);
        if (!list) continue;
        for (const seg of list) {
          if (seen.has(seg)) continue;
          seen.add(seg);
          const [ax, ay, bx, by] = seg;
          const distance = segmentDistance(
            cx, cy,
            stage.left + ax * stage.width, stage.top + ay * stage.height,
            stage.left + bx * stage.width, stage.top + by * stage.height,
          );
          if (distance < nearest) nearest = distance;
        }
      }
    }
    return nearest === Infinity ? Infinity : nearest - radius - inkHalf;
  }

  /* The closest point on any wall to a normalised plan point (0..1), searched
     in the grid cells within SNAP_REACH. Returns null when the walls have not
     been lifted (no plan drawn yet), or when the nearest wall is further away
     than a tap should reasonably be nudged. */

  function nearestWallPoint(nx, ny) {
    if (!wallGrid) return null;
    const n = wallGrid.n;
    const i0 = Math.max(0, Math.floor((nx - SNAP_REACH) * n));
    const i1 = Math.min(n - 1, Math.floor((nx + SNAP_REACH) * n));
    const j0 = Math.max(0, Math.floor((ny - SNAP_REACH) * n));
    const j1 = Math.min(n - 1, Math.floor((ny + SNAP_REACH) * n));

    const seen = new Set();
    let best = null;
    let bestDistance = SNAP_REACH;
    for (let i = i0; i <= i1; i += 1) {
      for (let j = j0; j <= j1; j += 1) {
        const list = wallGrid.cells.get(`${i},${j}`);
        if (!list) continue;
        for (const seg of list) {
          if (seen.has(seg)) continue;
          seen.add(seg);
          const [ax, ay, bx, by] = seg;
          const dx = bx - ax;
          const dy = by - ay;
          const len = dx * dx + dy * dy;
          const t = len ? Math.max(0, Math.min(1, ((nx - ax) * dx + (ny - ay) * dy) / len)) : 0;
          const px = ax + t * dx;
          const py = ay + t * dy;
          const distance = Math.hypot(nx - px, ny - py);
          if (distance < bestDistance) {
            bestDistance = distance;
            best = { x: px, y: py };
          }
        }
      }
    }
    return best;
  }

  const overlaps = (a, b, pad = 0) => a.left < b.right + pad
    && a.right > b.left - pad
    && a.top < b.bottom + pad
    && a.bottom > b.top - pad;

  /* Lexicographic compare, so the first difference decides the priority. */
  function lexLess(a, b) {
    for (let i = 0; i < a.length; i += 1) {
      if (a[i] !== b[i]) return a[i] < b[i];
    }
    return false;
  }

  const insideView = (rect, view) => rect.left >= view.left + 6
    && rect.top >= view.top + 6
    && rect.right <= view.right - 6
    && rect.bottom <= view.bottom - 6;

  function bubbleCandidates(dotX, dotY, radius, minRadius) {
    const list = [];
    const seen = new Set();
    for (const scale of BUBBLE_SCALES) {
      const r = Math.max(minRadius, radius * scale);
      const key = Math.round(r * 10);
      if (seen.has(key)) continue;
      seen.add(key);
      for (const deg of BUBBLE_ANGLES) {
        const a = (deg * Math.PI) / 180;
        list.push({
          angle: deg,
          scale,
          x: dotX + Math.sin(a) * r,
          y: dotY - Math.cos(a) * r,
        });
      }
    }
    return list;
  }

  function bubbleRect(outer, cx, cy, bw, bh) {
    return {
      left: outer.left + cx - bw / 2,
      top: outer.top + cy - bh / 2,
      right: outer.left + cx + bw / 2,
      bottom: outer.top + cy + bh / 2,
    };
  }

  /* Measure the pieces of a full pin marker. */
  function measurePin(el) {
    const bubble = el.querySelector('.pin__bubble');
    const stem = el.querySelector('.pin__stem');
    if (!bubble || !stem) return null;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const bw = bubble.offsetWidth;
    const bh = bubble.offsetHeight;
    if (!w || !h || !bw || !bh) return null;
    return { el, bubble, stem, w, h, bw, bh };
  }

  /* Turn a remembered { angle, scale } into a bubble centre relative to the
     pin's top-left, for the current pin/bubble size. */
  function spotPoint(spot, w, h, bw, bh) {
    const dotX = w / 2;
    const dotY = h - 6.5;
    const radius = Math.max(0, dotY - bh / 2);
    const minRadius = bw / 2 + DOT_CLEAR + 0.5;
    const r = Math.max(minRadius, radius * spot.scale);
    const angle = (spot.angle * Math.PI) / 180;
    return { x: dotX + Math.sin(angle) * r, y: dotY - Math.cos(angle) * r, dotX, dotY };
  }

  function applySpotTo(parts, spot) {
    const point = spotPoint(spot, parts.w, parts.h, parts.bw, parts.bh);
    const dx = point.x - point.dotX;
    const dy = point.y - point.dotY;

    parts.bubble.style.left = `${point.x - parts.bw / 2}px`;
    parts.bubble.style.top = `${point.y - parts.bh / 2}px`;
    parts.bubble.style.marginLeft = '0';

    parts.stem.style.left = `${point.dotX - 1}px`;
    parts.stem.style.top = 'auto';
    parts.stem.style.bottom = `${parts.h - point.dotY}px`;
    parts.stem.style.height = `${Math.hypot(dx, dy)}px`;
    parts.stem.style.marginLeft = '0';
    parts.stem.style.transformOrigin = '50% 100%';
    parts.stem.style.transform = `rotate(${(Math.atan2(dx, -dy) * 180) / Math.PI}deg)`;
    return point;
  }

  function applySpot(el, spot) {
    const parts = measurePin(el);
    return parts ? applySpotTo(parts, spot) : null;
  }

  function resetBubbleStyles() {
    for (const el of els.markers.querySelectorAll('.pin')) {
      const bubble = el.querySelector('.pin__bubble');
      const stem = el.querySelector('.pin__stem');
      if (bubble) {
        bubble.style.left = '';
        bubble.style.top = '';
        bubble.style.marginLeft = '';
      }
      if (stem) {
        stem.style.left = '';
        stem.style.top = '';
        stem.style.bottom = '';
        stem.style.height = '';
        stem.style.marginLeft = '';
        stem.style.transform = '';
        stem.style.transformOrigin = '';
      }
    }
  }

  function scheduleBubbles(delay = 0) {
    if (bubblesTimer) clearTimeout(bubblesTimer);
    bubblesTimer = setTimeout(placeBubbles, reduceMotion.matches ? 0 : delay);
  }

  function placeBubbles() {
    bubblesTimer = 0;
    if (state.pinMode !== 'pin') return;
    /* Mid-transition the pin positions are still moving; wait for the settle. */
    if (els.stage.classList.contains('is-animating')) { scheduleBubbles(300); return; }

    const stage = els.stage.getBoundingClientRect();
    if (!stage.width || !stage.height) { scheduleBubbles(60); return; }

    const view = els.viewport.getBoundingClientRect();
    const items = [];
    for (const el of els.markers.querySelectorAll('.pin')) {
      if (el.classList.contains('pin--draft')) continue;
      const pin = el.__pin;
      const parts = measurePin(el);
      if (!pin || !parts) continue;
      items.push({
        pin,
        index: items.length,
        ...parts,
        rect: el.getBoundingClientRect(),
        spot: bubbleSpots.get(pin) || null,
      });
    }
    if (!items.length) return;

    const dots = [];
    for (const item of items) {
      item.dot = { x: item.rect.left + item.w / 2, y: item.rect.top + item.h - 6.5 };
      dots.push(item.dot);
      const spot = item.spot || { angle: 0, scale: 1 };
      item.center = spotPoint(spot, item.w, item.h, item.bw, item.bh);
      item.box = bubbleRect(item.rect, item.center.x, item.center.y, item.bw, item.bh);
      /* Reapply a remembered spot: after switching back from dots, the inline
         offsets were cleared, and this is where they come back. */
      if (item.spot) applySpotTo(item, item.spot);
    }

    for (const item of items) {
      let density = 0;
      for (const other of items) {
        if (other === item) continue;
        const dx = other.dot.x - item.dot.x;
        const dy = other.dot.y - item.dot.y;
        density += 1 / (Math.hypot(dx, dy) + 20);
      }
      item.density = density;
    }

    /* Only markers that are new or actually overlapping may move. Everything
       else keeps the spot it already had, so selecting a pin never shuffles the
       board. */
    const moving = new Set();
    for (const item of items) if (!item.spot) moving.add(item);

    for (let i = 0; i < items.length; i += 1) {
      for (let j = i + 1; j < items.length; j += 1) {
        const a = items[i];
        const b = items[j];
        if (!overlaps(a.box, b.box, 2)) continue;
        if (!a.spot && !b.spot) { moving.add(a); moving.add(b); }
        else if (!a.spot) moving.add(a);
        else if (!b.spot) moving.add(b);
        else moving.add(a.spot.order <= b.spot.order ? a : b);
      }
    }

    const occupied = items
      .filter((item) => !moving.has(item))
      .map((item) => item.box);

    const queue = [...moving];
    queue.sort((a, b) => {
      if (!a.spot && b.spot) return -1;
      if (a.spot && !b.spot) return 1;
      if (!a.spot) {
        if (a.index === state.selected) return -1;
        if (b.index === state.selected) return 1;
        return b.density - a.density || a.index - b.index;
      }
      return a.spot.order - b.spot.order;
    });

    let nextOrder = spotOrder;
    for (const item of queue) {
      const dotX = item.w / 2;
      const dotY = item.h - 6.5;             // the dot's centre (bottom: 2, 9px tall)
      const radius = Math.max(0, dotY - item.bh / 2);
      const minRadius = item.bw / 2 + DOT_CLEAR + 0.5;
      const reach = item.bw / 2 + DOT_CLEAR;
      let choice = null;
      let bestKey = null;

      for (const [order, candidate] of bubbleCandidates(dotX, dotY, radius, minRadius).entries()) {
        const box = bubbleRect(item.rect, candidate.x, candidate.y, item.bw, item.bh);
        if (!insideView(box, view)) continue;

        const cx = item.rect.left + candidate.x;
        const cy = item.rect.top + candidate.y;
        let dotHits = 0;
        for (const dot of dots) {
          const dx = cx - dot.x;
          const dy = cy - dot.y;
          if (dx * dx + dy * dy < reach * reach) dotHits += 1;
        }
        let bubbleHits = 0;
        for (const other of occupied) if (overlaps(box, other, 2)) bubbleHits += 1;
        const wallScore = Math.max(0, WALL_GAP - wallDistance(cx, cy, item.bw / 2, stage));

        /* The overlap is what forced the move, so clear it first; then stay off
           the pins' exact spots and the hand-drawn walls. */
        const key = [bubbleHits, dotHits, wallScore, order];
        if (!bestKey || lexLess(key, bestKey)) {
          bestKey = key;
          choice = { angle: candidate.angle, scale: candidate.scale, box };
        }
      }

      if (!choice) {
        const point = spotPoint({ angle: 0, scale: 1 }, item.w, item.h, item.bw, item.bh);
        choice = {
          angle: 0,
          scale: 1,
          box: bubbleRect(item.rect, point.x, point.y, item.bw, item.bh),
        };
      }

      const spot = { angle: choice.angle, scale: choice.scale, order: nextOrder };
      nextOrder += 1;
      bubbleSpots.set(item.pin, spot);
      item.spot = spot;
      applySpotTo(item, spot);
      item.box = choice.box;
      occupied.push(choice.box);
    }
    spotOrder = nextOrder;
  }

  /* Forget every remembered spot and lay the whole board out from scratch. */
  function tidyMarkers() {
    bubbleSpots = new WeakMap();
    spotOrder = 0;
    renderMarkers();
    placeBubbles();
    toast('Markers tidied');
  }

  function renderCard() {
    if (state.selected === null) return;
    const pin = state.pins[state.selected];
    if (!pin) return;

    const colour = colourFor(pin.colour);
    const look = lookFor(colour);
    const area = cap(nearestArea(pin.x, pin.y));
    const list = state.cardView === 'list';

    els.cardDisc.style.setProperty('--pin-bg', look.bg);
    els.cardTitle.textContent = list ? 'Problems' : (pin.number ? `${look.label} ${pin.number}` : look.label);
    els.cardArea.textContent = list ? `${state.pins.length} pins on this board` : area;

    if (pin.caption) {
      els.cardNote.textContent = pin.caption;
      els.cardNote.hidden = false;
    } else {
      els.cardNote.hidden = true;
      els.cardNote.textContent = '';
    }
    resetRemove();
  }

  /* -------------------------------------------------------------- selection --- */

  /* Selecting a pin does not bring the card back: once it has been collapsed it
     stays out of the way, and only the Details button reopens it. The selection
     ring and the counter still follow the tap, so the board answers on its own. */
  function selectPin(index, { focus = false } = {}) {
    if (!state.pins[index]) return;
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

  /* ------------------------------------------------------------ undo / redo --- */

  /* Every change to the board captures the pins and selection *before* it runs,
     so Undo can put the board back exactly. A step is a snapshot, not a diff:
     boards are at most 40 pins, so the memory is trivial and restoring one can
     never leave a half-applied change behind. Redo is the mirror: undoing moves
     the current snapshot onto the redo pile, and any fresh change clears it. */
  const UNDO_LIMIT = 30;

  let undoStack = [];   // [{ pins: [...], selected, label }]
  let redoStack = [];
  /* A change that arrives while a snapshot is being restored would record the
     restored board as if the user had done it; this flag suppresses that. */
  let restoring = false;

  const snapshot = () => ({
    pins: state.pins.map((pin) => ({ ...pin })),
    selected: state.selected,
  });

  /* Record the board as it stands now. Call this before the change, from any
     routine that alters state.pins or state.selected. `label` names the undo in
     the button's tooltip ("Undo remove"). */
  function commit(label) {
    if (restoring) return;
    undoStack.push({ ...snapshot(), label });
    if (undoStack.length > UNDO_LIMIT) undoStack.shift();
    redoStack = [];
    refreshUndoControls();
  }

  /* Put a snapshot back on screen: pins, selection, link and layout. */
  function applySnapshot(snap) {
    restoring = true;
    state.pins = snap.pins.map((pin) => ({ ...pin }));
    state.selected = snap.selected !== null && state.pins[snap.selected] ? snap.selected : null;
    state.draft = null;
    state.editing = false;
    state.editingIndex = null;
    /* Undo restores the board, not the panel: a card put away stays away. */
    state.cardView = 'details';
    writeHash(state.pins);
    render();
    relayout();
    const pin = state.selected !== null ? state.pins[state.selected] : null;
    if (pin) focusPin(pin, Math.max(state.zoom, 1.2), true);
    else {
      endZoomPeek();
      centreOn(0.5, 0.5, 1, true);
    }
    restoring = false;
    /* Undo and redo are edits too, so the collection follows them. */
    saveCurrentCollection();
  }

  function undo() {
    const step = undoStack.pop();
    if (!step) {
      toast('Nothing to undo');
      return;
    }
    redoStack.push({ ...snapshot(), label: step.label });
    applySnapshot(step);
    toast(`Undid ${step.label}`);
    refreshUndoControls();
  }

  function redo() {
    const step = redoStack.pop();
    if (!step) {
      toast('Nothing to redo');
      return;
    }
    undoStack.push({ ...snapshot(), label: step.label });
    applySnapshot(step);
    toast(`Redid ${step.label}`);
    refreshUndoControls();
  }

  /* A fresh link is a new board, not an edit of this one: history would let a
     reader undo their way into someone else's pins. */
  function clearHistory() {
    undoStack = [];
    redoStack = [];
    refreshUndoControls();
  }

  function refreshUndoControls() {
    const undoStep = undoStack[undoStack.length - 1];
    const redoStep = redoStack[redoStack.length - 1];
    els.undoBtn.disabled = !undoStep;
    els.redoBtn.disabled = !redoStep;
    const undoName = undoStep ? `Undo ${undoStep.label}` : 'Nothing to undo';
    const redoName = redoStep ? `Redo ${redoStep.label}` : 'Nothing to redo';
    els.undoBtn.setAttribute('aria-label', undoName);
    els.undoBtn.title = undoName;
    els.redoBtn.setAttribute('aria-label', redoName);
    els.redoBtn.title = redoName;
    if (undoStep) els.undoBtn.dataset.count = String(undoStack.length);
    else delete els.undoBtn.dataset.count;
  }

  let removeArmed = false;
  let removeTimer = 0;

  function resetRemove() {
    removeArmed = false;
    clearTimeout(removeTimer);
    els.removeBtn.textContent = 'Remove';
    els.removeBtn.classList.remove('is-armed');
  }

  function removeSelected() {
    if (state.selected === null) return;
    if (!removeArmed) {
      removeArmed = true;
      els.removeBtn.textContent = 'Remove?';
      els.removeBtn.classList.add('is-armed');
      removeTimer = setTimeout(resetRemove, 4000);
      return;
    }
    resetRemove();
    const index = state.selected;
    const removed = state.pins[index];
    if (!removed) return;
    commit(`remove of ${lookFor(colourFor(removed.colour)).label}${removed.number ? ` ${removed.number}` : ''}`);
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
    toast('Pin removed — Undo (or Ctrl+Z) brings it back', {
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
      button.className = 'problem' + (index === state.selected ? ' is-selected' : '');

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
    if (state.cardView === 'list') closeProblems(); else openProblems();
  }

  /* ---------------------------------------------------------- collections --- */

  /* A collection is a named set of pins kept in this browser — and the board you
     are looking at is always one of them. It saves as you edit, so there is no
     separate "save a copy" step to explain: naming something is renaming the
     board you are on. Opening a link makes a collection rather than overwriting
     the current one, because a link is somebody else's board arriving in yours. */
  function currentCollection(store = readCollections()) {
    return state.collectionId ? collectionById(store, state.collectionId) : null;
  }

  /* Saving can fail because the browser refused the write (quota, private mode)
     or because the collection list is full and a board arrived from a link. Say
     so on the Saved button and in its sheet, and toast once per new problem. */
  let saveProblem = '';
  let remotePending = false;

  function setSaveProblem(kind) {
    const next = kind || '';
    const changed = Boolean(next) && saveProblem !== next;
    saveProblem = next;
    const full = next === 'full';
    const write = next === 'write';
    const removed = next === 'removed';
    els.collectionsWarning.textContent = full
      ? `This board isn’t in Saved: the ${MAX_COLLECTIONS}-collection list is full. Delete a collection, then make an edit to save it.`
      : (write
        ? 'Changes aren’t being saved in this browser. Export a copy so they don’t get lost.'
        : (removed ? 'This collection was deleted in another tab. Your board is still here; your next edit saves it as a new collection.' : ''));
    els.collectionsWarning.hidden = !next;
    els.savedBtn.classList.toggle('has-warning', Boolean(next));
    const label = next ? 'Saved — changes are not being saved' : 'Saved collections';
    els.savedBtn.setAttribute('aria-label', label);
    els.savedBtn.title = label;
    if (!changed) return;
    toast(full
      ? 'Not saved — the collection list is full'
      : (write
        ? 'Couldn’t save in this browser — export a copy'
        : 'Collection removed in another tab — this board is still here'));
  }

  function writeStore(store) {
    if (writeCollections(store)) return true;
    setSaveProblem('write');
    return false;
  }

  /* Make a collection and adopt it. `pins` may be empty — a new collection starts
     with nothing on the board. Nothing already saved is ever evicted to fit it. */
  function addCollection(name, pins, { makeCurrent = true } = {}) {
    const result = addCollectionToStore(readCollections(), name, pins, { makeCurrent });
    if (!result.ok) return result;
    if (!writeCollections(result.store)) {
      setSaveProblem('write');
      return { ok: false, reason: 'write', store: result.store, entry: result.entry };
    }
    if (makeCurrent) {
      state.collectionId = result.entry.id;
      state.detached = null;
    }
    return result;
  }

  /* Keep the active collection in step with the board. Called after every edit
     instead of asking the user to save one. Returns false when the edit is only
     in the page and the link, not in Saved. */
  function saveCurrentCollection() {
    if (state.collectionId === null) {
      if (!state.pins.length) {
        setSaveProblem('');
        return true;
      }
      const added = addCollection(state.pendingCollectionName || NEW_NAME, state.pins);
      if (!added.ok) {
        setSaveProblem(added.reason);
        return false;
      }
      state.pendingCollectionName = '';
      setSaveProblem('');
      return true;
    }

    const saved = savePinsInStore(readCollections(), state.collectionId, state.pins);
    if (!saved.entry) {
      /* The collection vanished underneath this board. Keep the board on screen
         and try to save it as a new collection rather than writing it into a
         different one that happens to be current in storage. */
      state.collectionId = null;
      state.pendingCollectionName = NEW_NAME;
      return saveCurrentCollection();
    }
    if (!writeCollections(saved.store)) {
      setSaveProblem('write');
      return false;
    }
    setSaveProblem('');
    return true;
  }

  const sameBoard = (a, b) => a.length === b.length
    && boardHash(a, 0) === boardHash(b, 0);

  /* Adopt the board the URL describes. A link for a board we already hold opens
     that collection rather than making a duplicate, so reloading and following
     the same link twice are both harmless. A full list keeps the link's board on
     screen without evicting anything; its first edit will save it as a new
     collection once room exists. */
  function adoptHashBoard(pins, selected) {
    state.detached = null;
    const store = readCollections();
    const active = state.collectionId
      ? collectionById(store, state.collectionId)
      : collectionById(store, store.current);
    const known = store.items.find((entry) => sameBoard(entry.pins, pins));

    if (known) {
      let pointerFailed = false;
      if (store.current !== known.id || state.collectionId !== known.id) {
        store.current = known.id;
        pointerFailed = !writeStore(store);
      }
      state.collectionId = known.id;
      state.pendingCollectionName = '';
      state.pins = known.pins.map((pin) => ({ ...pin }));
      state.selected = Math.min(selected, state.pins.length - 1);
      /* The board itself is already in Saved; only clear a previous warning
         when the pointer write (if one was needed) actually succeeded. */
      if (!pointerFailed) setSaveProblem('');
      return { ok: true, entry: known };
    }
    if (active && sameBoard(active.pins, pins)) {
      state.collectionId = active.id;
      state.pendingCollectionName = '';
      state.pins = pins;
      state.selected = Math.min(selected, pins.length - 1);
      setSaveProblem('');
      return { ok: true, entry: active };
    }

    const added = addCollection(LINK_NAME, pins);
    state.pins = pins.map((pin) => ({ ...pin }));
    state.selected = Math.min(selected, state.pins.length - 1);
    if (!added.ok) {
      state.collectionId = null;
      state.pendingCollectionName = LINK_NAME;
      setSaveProblem(added.reason);
      return { ok: false, reason: added.reason };
    }
    state.pendingCollectionName = '';
    setSaveProblem('');
    return { ok: true, entry: added.entry };
  }

  /* Another tab wrote the collection store. This tab edits by collection id,
     never by the shared current pointer, so a different collection selected
     elsewhere is none of its business. But if its own collection changed or
     vanished, follow that rather than overwrite it later with stale pins. */
  function syncFromOtherTab() {
    const store = readCollections();
    if (els.collections.open && !renameId) renderCollections();

    if (state.collectionId === null) {
      /* If another tab undoes its deletion while this board is still untouched,
         rejoin the restored collection instead of making a duplicate on the
         next edit. If this tab has edited in the meantime, leave it detached. */
      const away = state.detached;
      const back = away ? collectionById(store, away.id) : null;
      if (back && away.print === boardHash(state.pins, 0) && sameBoard(back.pins, state.pins)) {
        state.collectionId = back.id;
        state.pendingCollectionName = '';
        state.detached = null;
        if (saveProblem === 'removed') setSaveProblem('');
        if (els.collections.open && !renameId) renderCollections();
        toast(`Reconnected to “${back.name}” restored in another tab`);
      }
      return;
    }

    const entry = collectionById(store, state.collectionId);
    if (!entry) {
      state.detached = {
        id: state.collectionId,
        print: boardHash(state.pins, 0),
      };
      state.collectionId = null;
      state.pendingCollectionName = state.pins.length ? NEW_NAME : '';
      clearHistory();
      setSaveProblem('removed');
      return;
    }
    state.detached = null;
    if (sameBoard(entry.pins, state.pins)) return;

    /* A composer or picking mode is working against the old pins. Let it
       finish (or be cancelled), then refresh; do not yank the board away. */
    if (remotePending) return;
    if (els.composer.open || state.picking) {
      remotePending = true;
      toast('Changed in another tab — finish what you are doing to refresh');
      return;
    }

    state.pins = entry.pins.map((pin) => ({ ...pin }));
    if (state.selected !== null) {
      state.selected = state.pins.length ? Math.min(state.selected, state.pins.length - 1) : null;
    }
    state.draft = null;
    state.editing = false;
    state.editingIndex = null;
    state.cardView = 'details';
    clearHistory();
    writeHash(state.pins);
    render();
    relayout();
    toast(`Updated “${entry.name}” from another tab`);
  }

  function flushRemoteChange() {
    if (!remotePending || els.composer.open || state.picking) return;
    remotePending = false;
    syncFromOtherTab();
  }

  let collectionsUndo = null;
  let collectionsUndoTimer = 0;
  let collectionsStatusTimer = 0;
  let renameId = null;
  let openMenuId = null;
  let deleteArmedId = null;
  let deleteArmTimer = 0;

  function clearCollectionsUndo() {
    collectionsUndo = null;
    clearTimeout(collectionsUndoTimer);
    els.collectionsUndo.hidden = true;
    els.collectionsUndo.textContent = '';
  }

  function setCollectionsStatus(text, { keepUndo = false } = {}) {
    clearTimeout(collectionsStatusTimer);
    els.collectionsStatusText.textContent = text || '';
    if (!keepUndo) clearCollectionsUndo();
  }

  function flashCollectionsStatus(text, options) {
    setCollectionsStatus(text, options);
    collectionsStatusTimer = setTimeout(() => {
      els.collectionsStatusText.textContent = '';
    }, 3000);
  }

  function showCollectionsUndo(entry, index) {
    setCollectionsStatus(`Deleted “${entry.name}”.`);
    collectionsUndo = { entry, index };
    els.collectionsUndo.textContent = 'Undo';
    els.collectionsUndo.hidden = false;
    clearTimeout(collectionsUndoTimer);
    collectionsUndoTimer = setTimeout(() => {
      clearCollectionsUndo();
      els.collectionsStatusText.textContent = '';
    }, 8000);
  }

  function undoDeleteCollection() {
    if (!collectionsUndo) return;
    const { entry, index } = collectionsUndo;
    const restored = restoreToStore(readCollections(), entry, index);
    if (!restored.ok) {
      renderCollections();
      /* Keep the Undo affordance: after freeing a slot, the same restore can
         be tried again while the token is still on screen. */
      flashCollectionsStatus(restored.reason === 'full'
        ? `Couldn’t restore “${entry.name}”: the ${MAX_COLLECTIONS}-collection list is full.`
        : `“${entry.name}” is already saved again.`, { keepUndo: true });
      return;
    }
    if (!writeStore(restored.store)) {
      flashCollectionsStatus(`Couldn’t restore “${entry.name}” — try again.`, { keepUndo: true });
      return;
    }
    clearCollectionsUndo();
    renderCollections();
    flashCollectionsStatus(`Restored “${entry.name}”.`);
  }

  const pinCount = (entry) => `${entry.pins.length} ${entry.pins.length === 1 ? 'pin' : 'pins'}`;

  const savedDate = (ts) => {
    if (!ts) return '';
    return new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  };

  function rowShareButton(entry) {
    const share = document.createElement('button');
    share.type = 'button';
    share.className = 'collec__act collec__share';
    share.textContent = 'Share';
    share.setAttribute('aria-label', `Share ${entry.name}`);
    share.addEventListener('click', () => {
      if (openMenuId !== null || deleteArmedId !== null) {
        openMenuId = null;
        deleteArmedId = null;
        renderCollections();
      }
      shareCollection(entry);
    });
    return share;
  }

  function rowRenameButton(entry) {
    const rename = document.createElement('button');
    rename.type = 'button';
    rename.className = 'collec__act collec__rename-act';
    rename.textContent = 'Rename';
    rename.setAttribute('aria-label', `Rename ${entry.name}`);
    rename.addEventListener('click', () => {
      openMenuId = null;
      deleteArmedId = null;
      renameId = entry.id;
      renderCollections();
    });
    return rename;
  }

  function rowDeleteButton(entry) {
    const armed = deleteArmedId === entry.id;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'collec__act collec__delete' + (armed ? ' is-armed' : '');
    remove.textContent = armed ? 'Delete?' : 'Delete';
    remove.setAttribute('aria-label', armed ? `Confirm delete ${entry.name}` : `Delete ${entry.name}`);
    remove.addEventListener('click', () => requestDeleteCollection(entry));
    return remove;
  }

  /* Show Share, Rename and Delete on the row while the name still fits beside
     them. When it does not, the row switches to the compact form with a ⋯
     button instead, so the actions are always there but only cost a menu when
     needed. */
  function fitCollectionRows() {
    if (!els.collections.open) return;
    for (const item of els.collectionList.querySelectorAll('.collec')) {
      if (!item.querySelector('.collec__inline')) continue;
      item.classList.remove('is-compact');
      const name = item.querySelector('.collec__name');
      const meta = item.querySelector('.collec__meta');
      const fits = name.scrollWidth <= name.clientWidth + 1
        && meta.scrollWidth <= meta.clientWidth + 1;
      item.classList.toggle('is-compact', !fits);
      if (fits && item.dataset.id === openMenuId) {
        openMenuId = null;
        deleteArmedId = null;
        const menu = item.querySelector('.collec__menu');
        if (menu) menu.remove();
        const more = item.querySelector('.collec__more');
        if (more) more.setAttribute('aria-expanded', 'false');
      }
    }
  }

  function renderCollections() {
    const store = readCollections();
    const frag = document.createDocumentFragment();

    for (const entry of store.items) {
      const isCurrent = entry.id === state.collectionId;
      const item = document.createElement('li');
      item.className = 'collec' + (isCurrent ? ' is-current' : '');
      item.dataset.id = entry.id;

      if (renameId === entry.id) {
        const input = document.createElement('input');
        input.className = 'collec__rename';
        input.type = 'text';
        input.maxLength = 40;
        input.value = entry.name;
        input.setAttribute('aria-label', `Name for ${entry.name}`);
        let settled = false;
        const finish = (commitName) => {
          if (settled) return;
          settled = true;
          renameId = null;
          if (commitName) renameCollection(entry, input.value);
          else renderCollections();
        };
        input.addEventListener('keydown', (event) => {
          if (event.key === 'Enter') { event.preventDefault(); finish(true); }
          else if (event.key === 'Escape') { event.preventDefault(); finish(false); }
        });
        input.addEventListener('blur', () => finish(true));
        item.append(input);
        frag.append(item);
        queueMicrotask(() => { input.focus(); input.select(); });
        continue;
      }

      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'collec__body';
      open.setAttribute('aria-label', isCurrent ? `Current collection, ${entry.name}` : `Open ${entry.name}`);
      const name = document.createElement('span');
      name.className = 'collec__name';
      name.textContent = entry.name;
      const meta = document.createElement('span');
      meta.className = 'collec__meta';
      meta.textContent = `${pinCount(entry)} · ${savedDate(entry.savedAt)}`;
      open.append(name, meta);
      open.addEventListener('click', () => switchCollection(entry));

      item.append(open);

      if (isCurrent) {
        const badge = document.createElement('span');
        badge.className = 'collec__badge';
        badge.textContent = 'Current';
        item.append(badge);
      }

      const inline = document.createElement('div');
      inline.className = 'collec__inline';
      inline.append(rowShareButton(entry), rowRenameButton(entry), rowDeleteButton(entry));
      item.append(inline);

      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'collec__more';
      more.textContent = '⋯';
      more.setAttribute('aria-label', `Options for ${entry.name}`);
      more.setAttribute('aria-expanded', String(openMenuId === entry.id));
      more.addEventListener('click', () => {
        openMenuId = openMenuId === entry.id ? null : entry.id;
        deleteArmedId = null;
        renderCollections();
      });
      item.append(more);

      if (openMenuId === entry.id) {
        const menu = document.createElement('div');
        menu.className = 'collec__menu';
        menu.append(rowShareButton(entry), rowRenameButton(entry), rowDeleteButton(entry));
        item.append(menu);
      }

      frag.append(item);
    }

    els.collectionList.replaceChildren(frag);
    fitCollectionRows();
    els.collectionsEmpty.hidden = store.items.length > 0;
    els.duplicateBtn.disabled = !collectionById(store, state.collectionId);
    els.boardName.textContent = boardTitle();
  }

  function renameCollection(entry, value) {
    const name = String(value || '').trim().slice(0, 40);
    if (!name) {
      renderCollections();
      return;
    }
    const renamed = renameInStore(readCollections(), entry.id, name);
    if (!renamed.entry) {
      renderCollections();
      return;
    }
    if (!writeStore(renamed.store)) {
      renderCollections();
      return;
    }
    renderCollections();
    flashCollectionsStatus(`Renamed to “${renamed.entry.name}”.`);
  }

  function requestDeleteCollection(entry) {
    if (deleteArmedId !== entry.id) {
      deleteArmedId = entry.id;
      clearTimeout(deleteArmTimer);
      deleteArmTimer = setTimeout(() => {
        deleteArmedId = null;
        renderCollections();
      }, 4000);
      renderCollections();
      return;
    }

    clearTimeout(deleteArmTimer);
    deleteArmedId = null;
    openMenuId = null;
    const store = readCollections();
    const wasCurrent = state.collectionId === entry.id;
    const removed = removeFromStore(store, entry.id);
    if (!removed.entry) {
      renderCollections();
      return;
    }
    let nextStore = removed.store;
    if (wasCurrent) {
      /* This tab's active collection may differ from the shared current
         pointer if another tab switched collections. Choose the neighbour of
         the collection that was actually deleted, then make it current. */
      const next = nextStore.items[removed.index] || nextStore.items[removed.index - 1] || null;
      nextStore = { current: next ? next.id : null, items: nextStore.items };
    }
    if (!writeStore(nextStore)) {
      renderCollections();
      return;
    }
    if (wasCurrent) {
      state.collectionId = nextStore.current;
      state.pendingCollectionName = '';
      setSaveProblem('');
      loadCurrentOrEmpty();
    }
    renderCollections();
    showCollectionsUndo(removed.entry, removed.index);
  }

  /* Put the active collection on the board, or an empty board when there is no
     saved collection behind it (a full list left a shared link unsaved). */
  function loadCurrentOrEmpty() {
    const current = currentCollection();
    state.pins = current ? current.pins.map((pin) => ({ ...pin })) : [];
    state.selected = state.pins.length ? 0 : null;
    state.draft = null;
    state.editing = false;
    state.editingIndex = null;
    state.details = true;
    state.cardView = 'details';
    state.pendingCollectionName = '';
    state.detached = null;
    clearHistory();
    writeHash(state.pins);
    render();
    relayout();
    if (state.pins.length) focusBoard(true);
    else {
      endZoomPeek();
      centreOn(0.5, 0.5, 1, true);
    }
  }

  function switchCollection(entry) {
    const store = readCollections();
    if (!store.items.some((candidate) => candidate.id === entry.id)) return;
    store.current = entry.id;
    const pointerSaved = writeStore(store);
    state.collectionId = entry.id;
    state.detached = null;
    if (pointerSaved) setSaveProblem('');
    els.collections.close();
    loadCurrentOrEmpty();
    if (state.pins.length) toast(`Opened “${entry.name}”`);
  }

  function collectionLimitMessage() {
    return `You have ${MAX_COLLECTIONS} collections — delete one before adding another.`;
  }

  function askNewCollection() {
    els.startAgainAsk.hidden = true;
    els.newCollectionForm.hidden = false;
    els.newCollectionName.value = NEW_NAME;
    els.newCollectionName.focus({ preventScroll: true });
    els.newCollectionName.select();
  }

  function closeNewCollection({ focus = true } = {}) {
    els.newCollectionForm.hidden = true;
    els.newCollectionName.value = '';
    if (focus) els.newCollectionBtn.focus({ preventScroll: true });
  }

  function newCollection() {
    const name = els.newCollectionName.value.trim().slice(0, 40);
    if (!name) {
      setCollectionsStatus('Give the new collection a name.');
      els.newCollectionName.focus({ preventScroll: true });
      return;
    }
    const result = addCollection(name, []);
    if (!result.ok) {
      if (result.reason === 'full') setCollectionsStatus(collectionLimitMessage());
      return;
    }
    setSaveProblem('');
    closeNewCollection({ focus: false });
    els.collections.close();
    loadCurrentOrEmpty();
    toast(`“${result.entry.name}” — drop a pin to start it`);
  }

  function duplicateCollection() {
    const current = currentCollection();
    if (!current) return;
    const copy = addCollection(`${current.name} copy`, state.pins);
    if (!copy.ok) {
      if (copy.reason === 'full') setCollectionsStatus(collectionLimitMessage());
      return;
    }
    setSaveProblem('');
    els.collections.close();
    loadCurrentOrEmpty();
    toast(`Copied to “${copy.entry.name}”`);
  }

  function openCollections() {
    renameId = null;
    openMenuId = null;
    deleteArmedId = null;
    els.startAgainAsk.hidden = true;
    els.newCollectionForm.hidden = true;
    els.newCollectionName.value = '';
    setCollectionsStatus('');
    renderCollections();
    els.collections.showModal();
    fitCollectionRows();
    els.collections.focus({ preventScroll: true });
  }

  /* ------------------------------------------------------------- files --- */

  function downloadText(filename, text) {
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportAll() {
    const store = readCollections();
    downloadText('pin-share-all.json', JSON.stringify({
      app: 'pin-share',
      version: 2,
      collections: store.items,
      current: store.current,
      board: state.pins.map((pin) => ({ ...pin })),
      selected: state.selected,
      prefs: { labels: state.labels, pinMode: state.pinMode },
    }, null, 2));
    flashCollectionsStatus('Exported everything.');
  }

  /* Add incoming collections without evicting anything. A changed version under
     an id already held arrives as a numbered imported copy; the file's entries
     that do not fit are reported and remain available to import again later. */
  function mergeCollections(incoming) {
    const merged = mergeIntoStore(readCollections(), incoming);
    if (!writeStore(merged.store)) {
      return { ...merged, added: 0, copied: 0, failed: true };
    }
    return {
      added: merged.added,
      copied: merged.copied,
      identical: merged.identical,
      skippedFull: merged.skippedFull,
      skippedInvalid: merged.skippedInvalid,
      failed: false,
    };
  }

  /* A file holds collections, and may also hold the board and settings it was
     exported with. Import brings in everything the file carries, so there is no
     second question to answer. The old `sets` shape is still accepted. */
  function applyImport(data) {
    const incoming = Array.isArray(data && data.collections) ? data.collections
      : (Array.isArray(data && data.sets) ? data.sets : []);
    const merged = mergeCollections(incoming);
    if (merged.failed) return;

    let boardText = '';
    let boardNote = '';
    if (data && Array.isArray(data.board) && data.board.length) {
      const pins = cleanPins(data.board);
      if (pins.length) {
        const selected = typeof data.selected === 'number' && data.selected >= 0 && data.selected < pins.length
          ? data.selected : 0;
        const addedBoard = addCollection(IMPORTED_BOARD_NAME, pins);
        if (!addedBoard.ok) {
          boardNote = addedBoard.reason === 'full'
            ? ' The file’s board was skipped because the list is full.'
            : ' The file’s board could not be saved.';
        } else {
          clearHistory();
          state.pins = addedBoard.entry.pins.map((pin) => ({ ...pin }));
          state.selected = selected;
          state.details = true;
          state.cardView = 'details';
          state.draft = null;
          state.editing = false;
          state.editingIndex = null;
          state.pendingCollectionName = '';
          writeHash(state.pins);
          els.collections.close();
          render();
          fitBase();
          focusBoard(true);
          boardText = ' and its board';
        }
      }
    }

    if (data && data.prefs && typeof data.prefs === 'object') {
      if (typeof data.prefs.labels === 'boolean') setLabels(data.prefs.labels);
      if (data.prefs.pinMode === 'pin' || data.prefs.pinMode === 'dot' || data.prefs.pinMode === 'tiny') {
        setPinMode(data.prefs.pinMode);
      }
    }

    renderCollections();
    const parts = [];
    if (merged.added) {
      parts.push(`Imported ${merged.added} ${merged.added === 1 ? 'collection' : 'collections'}`);
    }
    if (merged.copied) {
      parts.push(`${merged.copied} changed ${merged.copied === 1 ? 'version' : 'versions'} kept as ${merged.copied === 1 ? 'an imported copy' : 'imported copies'}`);
    }
    if (boardText) parts.push('opened its board');
    if (merged.identical) {
      parts.push(`${merged.identical} unchanged ${merged.identical === 1 ? 'collection was' : 'collections were'} already here`);
    }
    if (merged.skippedFull) {
      parts.push(`${merged.skippedFull} skipped because the ${MAX_COLLECTIONS}-collection list is full`);
    }
    if (merged.skippedInvalid) {
      parts.push(`${merged.skippedInvalid} unreadable ${merged.skippedInvalid === 1 ? 'entry was' : 'entries were'} ignored`);
    }
    let said = parts.join('; ');
    if (!said) {
      said = boardNote.trim() ? `Nothing was imported.${boardNote}` : 'Nothing to import.';
    } else {
      said = `${said.charAt(0).toUpperCase()}${said.slice(1)}${boardNote}`;
    }
    const shownBoard = Boolean(boardText);
    if (shownBoard) toast(merged.skippedFull || boardNote ? `${said}.` : said);
    else flashCollectionsStatus(`${said}.`);
  }

  function handleImportFile(event) {
    const file = els.importFile.files && els.importFile.files[0];
    els.importFile.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        applyImport(JSON.parse(String(reader.result)));
      } catch {
        flashCollectionsStatus('Couldn’t read that file.');
      }
    };
    reader.onerror = () => flashCollectionsStatus('Couldn’t read that file.');
    reader.readAsText(file);
  }

  /* ---------------------------------------------------------- start again --- */

  /* Clearing the board is an edit of the collection you are on, not a file
     operation, so it asks in place and leaves the sheet where it was. */
  function askStartAgain() {
    if (!state.pins.length) {
      setCollectionsStatus('There are no pins to clear.');
      return;
    }
    els.newCollectionForm.hidden = true;
    els.newCollectionName.value = '';
    const current = currentCollection();
    const n = state.pins.length;
    els.startAgainText.textContent = current
      ? `Clear all ${n} ${n === 1 ? 'pin' : 'pins'} from “${current.name}”?`
      : `Clear all ${n} ${n === 1 ? 'pin' : 'pins'}?`;
    els.startAgainAsk.hidden = false;
    els.startAgainYes.focus({ preventScroll: true });
  }

  function closeStartAgain() {
    els.startAgainAsk.hidden = true;
    els.startAgainBtn.focus({ preventScroll: true });
  }

  function startAgain() {
    els.startAgainAsk.hidden = true;
    commit('cleared collection');
    state.pins = [];
    state.selected = null;
    state.draft = null;
    state.editing = false;
    state.editingIndex = null;
    state.details = true;
    state.cardView = 'details';
    clearHash();
    els.collections.close();
    render();
    relayout();
    endZoomPeek();
    centreOn(0.5, 0.5, 1, true);
    saveCurrentCollection();
    els.dropBtn.focus({ preventScroll: true });
    toast('Collection cleared', {
      label: 'Undo',
      run: () => {
        undo();
      },
    });
  }

  /* --------------------------------------------------------------- composer --- */

  function populateColours() {
    const frag = document.createDocumentFragment();
    const entries = [{ id: null, label: OFF_PISTE, colours: null }, ...COLOURS];

    for (const colour of entries) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'colour' + (colour.id ? '' : ' colour--none');
      button.dataset.colour = colour.id || '';
      button.setAttribute('role', 'radio');
      button.setAttribute('aria-checked', 'false');
      button.setAttribute('aria-label', colour.id ? colour.label : `${OFF_PISTE} (no circuit colour)`);

      const disc = document.createElement('span');
      disc.className = 'colour__disc';
      if (colour.colours) {
        disc.style.setProperty(
          '--swatch-bg',
          colour.colours.length > 1
            ? `linear-gradient(135deg, ${colour.colours[0]} 0 49%, ${colour.colours[1]} 49% 100%)`
            : colour.colours[0],
        );
      }

      const label = document.createElement('span');
      label.className = 'colour__label';
      label.textContent = colour.id ? colour.label : OFF_PISTE;

      button.append(disc, label);
      button.addEventListener('click', () => selectColour(colour.id));
      frag.append(button);
    }

    els.colours.append(frag);
  }

  /* Circuit and number are chips under the note. Each opens its own small
     editor only when the note did not already supply the value. */
  function closeMetaPopover({ focus = null } = {}) {
    els.colourPicker.hidden = true;
    els.numberEditor.hidden = true;
    els.colourChip.setAttribute('aria-expanded', 'false');
    els.numberChip.setAttribute('aria-expanded', 'false');
    if (focus) focus.focus({ preventScroll: true });
  }

  function toggleMetaPopover(which) {
    if (!state.draft) return;
    const picker = which === 'colour' ? els.colourPicker : els.numberEditor;
    const chip = which === 'colour' ? els.colourChip : els.numberChip;
    const opening = picker.hidden;
    closeMetaPopover();
    if (!opening) return;
    picker.hidden = false;
    chip.setAttribute('aria-expanded', 'true');
    if (which === 'number') {
      els.number.focus({ preventScroll: true });
      els.number.select();
    }
  }

  function selectColour(id, { picked = true } = {}) {
    if (!state.draft) return;
    state.draft.colour = id;
    if (picked) {
      state.draft.colourPicked = true;
      state.draft.colourDetected = false;
    }
    syncColours();
    if (picked) closeMetaPopover({ focus: els.colourChip });
  }

  function setNumber(value, { picked = true } = {}) {
    if (!state.draft) return;
    state.draft.number = cleanNumber(value);
    if (picked) {
      state.draft.numberPicked = true;
      state.draft.numberDetected = false;
    }
    els.number.value = state.draft.number;
    updateNumberHint();
    renderMarkers();
  }

  function updateNumberHint() {
    const guessed = Boolean(state.draft
      && !state.draft.numberPicked
      && state.draft.numberDetected
      && state.draft.number);
    els.numberHint.hidden = !guessed;
    els.numberChip.classList.toggle('is-detected', guessed);
    const number = state.draft && state.draft.number ? state.draft.number : '';
    els.numberChipText.textContent = number || 'None';
    els.numberChip.setAttribute(
      'aria-label',
      `Number: ${number || 'none'}${guessed ? ', picked up from your note' : ''}`,
    );
  }

  function syncColours() {
    const selected = state.draft ? state.draft.colour : null;
    for (const button of els.colours.querySelectorAll('.colour')) {
      const on = button.dataset.colour === (selected || '');
      button.classList.toggle('is-selected', on);
      button.setAttribute('aria-checked', String(on));
    }

    const found = state.draft && selected ? colourFor(selected) : null;
    const guessed = Boolean(state.draft && !state.draft.colourPicked && state.draft.colourDetected && selected);
    const look = lookFor(found);
    els.colourChipDisc.style.setProperty(
      '--chip-bg',
      selected
        ? look.bg
        : 'repeating-linear-gradient(135deg, var(--hatch-a) 0 3px, var(--hatch-b) 3px 6px)',
    );
    els.colourChipText.textContent = selected ? look.label : OFF_PISTE;
    els.colourChip.classList.toggle('is-detected', guessed);
    els.colourChip.setAttribute(
      'aria-label',
      `Circuit colour: ${selected ? look.label : OFF_PISTE}${guessed ? ', picked up from your note' : ''}`,
    );
    els.colourHint.hidden = !guessed;
    els.colourHint.textContent = guessed ? `Picked up ${look.label} from your note.` : '';
    renderMarkers();
  }

  function openComposer(x, y, source, snapped = false) {
    closeMetaPopover();
    const last = state.pins[state.pins.length - 1];
    const inherit = !source && last && last.colour && last.number ? last : null;
    const colourBase = source ? source.colour : inherit ? inherit.colour : null;
    const numberBase = source ? source.number : inherit ? nextNumber(inherit.number) : '';

    state.draft = {
      x,
      y,
      colour: colourBase,
      colourBase,
      colourPicked: Boolean(source && source.colour),
      colourDetected: false,
      number: numberBase,
      numberBase,
      numberPicked: Boolean(source && source.number),
      numberDetected: false,
    };

    const area = cap(nearestArea(x, y));
    els.composerEyebrow.textContent = source ? 'Your pin' : 'New pin';
    els.composerTitle.textContent = source ? 'Edit pin' : 'Drop a pin';
    /* Say when the spot was pulled onto a wall, so the move never looks like a
       mis-aimed tap. */
    els.composerWhere.textContent = snapped ? `on the wall at ${area}` : `near ${area}`;
    els.composerWhere.classList.toggle('is-snapped', Boolean(snapped));
    els.caption.value = source ? source.caption : '';
    els.number.value = state.draft.number;
    els.savePin.textContent = source ? 'Update Pin' : 'Add Pin';

    if (!state.draft.colourPicked) {
      const found = detectColour(els.caption.value);
      state.draft.colour = found || colourBase;
      state.draft.colourDetected = Boolean(found);
    }
    if (!state.draft.numberPicked) {
      const found = detectNumber(els.caption.value);
      state.draft.number = found || numberBase;
      state.draft.numberDetected = Boolean(found);
      els.number.value = state.draft.number;
    }
    syncColours();
    updateNumberHint();
    state.composing = true;
    render();
    openedAt = performance.now();
    els.composer.showModal();
    els.composer.focus({ preventScroll: true });
  }

  let openedAt = 0;

  function closeComposer() {
    if (els.composer.open) els.composer.close();
  }

  function resetComposer() {
    state.draft = null;
    state.editing = false;
    state.editingIndex = null;
    state.composing = false;
    closeMetaPopover();
    stopPicking();
    render();
    flushRemoteChange();
  }

  function submitPin(event) {
    event.preventDefault();
    if (!state.draft) return;

    const caption = els.caption.value.trim().slice(0, 140);
    const pin = {
      x: state.draft.x,
      y: state.draft.y,
      colour: state.draft.colour,
      number: state.draft.number,
      caption,
    };

    const editingIndex = state.editingIndex;
    state.draft = null;
    /* Saving does not reopen a card that was put away: the pin lands selected
       and the toast says so, which is the confirmation the card was giving. */

    /* Another tab may have changed this collection while the composer was
       open. Never write this tab's stale pins over that version: keep this
       tab's edit in a separate copy. Clearing remotePending also stops the
       post-close refresh from discarding a local edit whose save failed. */
    const remote = remotePending && state.collectionId !== null
      ? collectionById(readCollections(), state.collectionId)
      : null;
    const separateCopy = Boolean(remote && !sameBoard(remote.pins, state.pins));
    if (remotePending) remotePending = false;

    const look = lookFor(colourFor(pin.colour));
    const name = `${look.label}${pin.number ? ` ${pin.number}` : ''}`;

    if (editingIndex !== null && state.pins[editingIndex]) {
      commit(`move of ${name}`);
      state.pins[editingIndex] = pin;
      state.selected = editingIndex;
    } else {
      commit(`pin ${name}`);
      state.pins.push(pin);
      state.selected = state.pins.length - 1;
    }
    state.editingIndex = null;

    let copyWhere = '';
    if (separateCopy) {
      const copyBase = `${remote.name} copy`;
      state.collectionId = null;
      state.detached = null;
      state.pendingCollectionName = copyBase;
      writeHash(state.pins);
      saveCurrentCollection();
      const made = currentCollection();
      const copyName = made ? made.name : copyBase;
      copyWhere = ` — another tab changed “${remote.name}”, so this goes to “${copyName}”`;
    } else {
      writeHash(state.pins);
      saveCurrentCollection();
    }
    closeComposer();
    render();
    relayout();
    centreOn(pin.x, pin.y, Math.max(state.zoom, 1.45), true);
    const area = cap(nearestArea(pin.x, pin.y));
    const count = state.pins.length;

    copyText(urlFor(state.pins)).then((ok) => {
      const long = linkIsLong(urlFor(state.pins));
      if (!ok) toast(`${area} pinned${copyWhere} — copy the link below`);
      else if (long) toast(`${area} pinned${copyWhere} — link copied, but it’s long`);
      else if (count > 1) toast(`${area} pinned${copyWhere} — ${count} pins, link copied`);
      else toast(`${area} pinned${copyWhere} — link copied`);
    });
  }

  /* --------------------------------------------------------------- actions --- */

  /* The picking prompt names the snap state, so flipping Snap mid-pick reads
     correctly straight away. `message` overrides it for a caller with a reason. */
  function pickMessage(editing) {
    if (editing) return 'Tap the new spot for this pin';
    return state.snap
      ? 'Tap a wall — the pin settles onto it'
      : 'Tap the plan to place a pin';
  }

  function startPicking({ editing = false, message = '' } = {}) {
    if (!editing && state.pins.length >= MAX_PINS) {
      toast(`That’s ${MAX_PINS} pins — the limit for one link`);
      return;
    }
    state.picking = true;
    state.editing = Boolean(editing && state.selected !== null);
    state.editingIndex = state.editing ? state.selected : null;
    els.pickText.textContent = message || pickMessage(state.editing);
    render();
    els.viewport.focus({ preventScroll: true });
    /* A mouse is already resting somewhere: show that spot straight away rather
       than waiting for the first move. */
    previewAtCursor();
  }

  function stopPicking() {
    if (!state.picking) return;
    hideAim();
    state.picking = false;
    state.editing = false;
    state.editingIndex = null;
    els.pickText.textContent = 'Tap the plan to place a pin';
    render();
    flushRemoteChange();
  }

  async function copyLink() {
    if (!state.pins.length) return;
    const ok = await copyText(urlFor(state.pins));
    if (!ok) {
      toast('Couldn’t copy — select the address bar');
      return;
    }
    toast(linkIsLong(urlFor(state.pins))
      ? 'Link copied — it’s long, some apps may truncate it'
      : 'Link copied');
  }

  /* ---------------------------------------------------------- share image --- */

  /* The native share sheet can carry a real image: the plan with only the
     selected pin on it, so the recipient sees the spot, not the whole board. */
  const PREVIEW_WIDTH = 1200;

  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('plan failed to load'));
      img.src = url;
    });
  }

  /* The share image is drawn on a canvas, so it reads the palette from the page
     rather than repeating its values: a scheme change reaches the PNG too. */
  function paletteColours() {
    const css = getComputedStyle(document.documentElement);
    const read = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
    return {
      ink: read('--ink', '#1d1a15'),
      paper: read('--paper', '#ffffff'),
      surface: read('--surface', '#fffdf8'),
      offPiste: read('--ink-soft', '#3a352c'),
    };
  }

  function drawMarker(ctx, cx, cy, radius, colourId, number) {
    const palette = paletteColours();
    const colour = colourFor(colourId);
    const colours = colour ? colour.colours : [palette.offPiste];
    const ink = colour ? colour.ink : palette.surface;
    const dotR = radius * 0.16;
    const bubbleY = cy - radius * 1.75;

    ctx.save();
    ctx.strokeStyle = colours[0];
    ctx.lineWidth = Math.max(2, radius * 0.07);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx, bubbleY);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, dotR + radius * 0.1, 0, Math.PI * 2);
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = Math.max(1, radius * 0.03);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, dotR + radius * 0.06, 0, Math.PI * 2);
    ctx.strokeStyle = palette.surface;
    ctx.lineWidth = Math.max(1, radius * 0.03);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
    ctx.fillStyle = colours[0];
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, bubbleY, radius, 0, Math.PI * 2);
    if (colours.length > 1) {
      const g = ctx.createLinearGradient(cx - radius, bubbleY - radius, cx + radius, bubbleY + radius);
      g.addColorStop(0, colours[0]);
      g.addColorStop(0.499, colours[0]);
      g.addColorStop(0.5, colours[1]);
      g.addColorStop(1, colours[1]);
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = colours[0];
    }
    ctx.fill();
    ctx.lineWidth = Math.max(2, radius * 0.105);
    ctx.strokeStyle = palette.ink;
    ctx.stroke();
    ctx.restore();

    if (number) {
      ctx.save();
      ctx.font = `750 ${radius * 0.66}px Inter, ui-sans-serif, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = radius * 0.1;
      ctx.strokeStyle = palette.ink;
      ctx.fillStyle = '#fff';
      ctx.strokeText(number, cx, bubbleY + radius * 0.03);
      ctx.fillText(number, cx, bubbleY + radius * 0.03);
      ctx.restore();
      return;
    }

    ctx.save();
    const size = radius * 0.9;
    ctx.translate(cx - size / 2, bubbleY - size / 2);
    ctx.scale(size / 24, size / 24);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke(new Path2D('M4.5 4.5h8l7 7-8 8-7-7v-8Z'));
    const hole = new Path2D();
    hole.arc(8.5, 8.5, 1.2, 0, Math.PI * 2);
    ctx.stroke(hole);
    ctx.restore();
  }

  async function buildPreviewFile() {
    if (state.selected === null || !state.pins[state.selected]) return null;
    const pin = state.pins[state.selected];
    const svg = document.querySelector('#plan svg');
    if (!svg) return null;

    const width = PREVIEW_WIDTH;
    const height = Math.round((width * MAP.h) / MAP.w);
    const clone = svg.cloneNode(true);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(width));
    clone.setAttribute('height', String(height));
    const xml = new XMLSerializer().serializeToString(clone);
    const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }));

    try {
      const img = await loadImage(url);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      /* The plan is a transparent drawing, so the image needs paper under it:
         without this it is shared with an empty background and reads differently
         wherever it lands. */
      ctx.fillStyle = paletteColours().paper;
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      drawMarker(ctx, pin.x * width, pin.y * height, width * 0.05, pin.colour, pin.number);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      return blob ? new File([blob], 'pinboard.png', { type: 'image/png' }) : null;
    } catch {
      return null;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function shareTextFor(pins) {
    const count = pins.length;
    if (count > 1) return `${count} pins on The Climbing Works plan`;
    if (!count) return 'The Climbing Works plan';
    const pin = pins[0];
    const area = cap(nearestArea(pin.x, pin.y));
    return pin.caption ? `${pin.caption} - ${area}, The Climbing Works` : `${area} - The Climbing Works`;
  }

  async function shareLink() {
    if (!state.pins.length) return;
    const url = urlFor(state.pins);
    const text = shareTextFor(state.pins);

    /* Where the platform can share files, send a real image of the pin. */
    if (navigator.share && navigator.canShare) {
      try {
        const file = await buildPreviewFile();
        if (file && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: 'Pinboard', text: `${text}\n${url}` });
          return;
        }
      } catch (error) {
        if (error && error.name === 'AbortError') return;
      }
    }

    if (navigator.share) {
      try {
        await navigator.share({ title: 'Pinboard', text, url });
        return;
      } catch (error) {
        if (error && error.name === 'AbortError') return;
      }
    }
    const ok = await copyText(url);
    toast(ok ? 'Link copied' : 'Couldn’t copy the link');
  }

  /* Share a saved collection's board without switching to it. The current
     collection uses the board on screen so an unsaved edit travels too. */
  async function shareCollection(entry) {
    const current = entry.id === state.collectionId;
    const pins = current ? state.pins : entry.pins;
    const url = current ? urlFor(pins) : `${baseUrl()}${boardHash(pins, null)}`;
    const text = shareTextFor(pins);
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Pinboard', text, url });
        return;
      } catch (error) {
        if (error && error.name === 'AbortError') return;
      }
    }
    const ok = await copyText(url);
    if (!ok) {
      flashCollectionsStatus('Couldn’t copy the link — select the address bar.');
      return;
    }
    flashCollectionsStatus(linkIsLong(url)
      ? 'Link copied — it’s long, some apps may truncate it.'
      : 'Link copied.');
  }

  /* One primary action: Share where a share sheet exists, Copy link where it
     does not. The icon follows the label. */
  const SHARE_ICON = '<path d="M12 15V3m0 0L8 7m4-4 4 4"/><path d="M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/>';
  const COPY_ICON = '<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1.5-1.5"/>';

  function setupShareButtons() {
    const canShare = Boolean(navigator.share);
    els.shareBtnText.textContent = canShare ? 'Share' : 'Copy link';
    els.shareBtn.setAttribute('aria-label', canShare ? 'Share this board' : 'Copy the link');
    els.shareBtn.title = canShare ? 'Share this board' : 'Copy the link';
    els.shareBtnIcon.innerHTML = canShare ? SHARE_ICON : COPY_ICON;
  }

  /* A phone shows the summary line and no more until it is asked: 135px of
     panel for a pin you can see behind it was the card outranking the plan. On
     a desktop the card is a small panel in the corner, so it stays whole. */
  function cardPeek() {
    return mobileQuery.matches && state.details && state.cardView === 'details' && !state.cardFull;
  }

  function setCardFull(full) {
    state.cardFull = Boolean(full);
    render();
    if (state.zoom < 1.001) relayout();
  }

  function setDetails(visible) {
    state.details = Boolean(visible);
    if (state.details) {
      state.cardView = 'details';
      state.cardFull = false;
    }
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
  const SNAP_REACH = 0.02; // plan-space radius a tap may travel to meet a wall
  function setSnap(on) {
    state.snap = Boolean(on);
    const label = state.snap ? 'Snap to walls: on' : 'Snap to walls: off';
    els.snapBtn.setAttribute('aria-pressed', String(state.snap));
    els.snapBtn.setAttribute('aria-label', label);
    els.snapBtn.title = label;
    els.snapText.textContent = state.snap ? 'Snap on' : 'Snap off';
    if (state.picking) els.pickText.textContent = pickMessage(state.editing);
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

  function applyPinMode() {
    els.markers.classList.toggle('markers--dots', state.pinMode === 'dot');
    els.markers.classList.toggle('markers--tiny', state.pinMode === 'tiny');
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
    if (mode === 'pin') placeBubbles(); else resetBubbleStyles();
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

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      /* fall through to the ancient way */
    }
    try {
      const field = document.createElement('textarea');
      field.value = text;
      field.setAttribute('readonly', '');
      field.style.position = 'fixed';
      field.style.top = '0';
      field.style.left = '-9999px';
      document.body.append(field);
      field.select();
      const ok = document.execCommand('copy');
      field.remove();
      return ok;
    } catch {
      return false;
    }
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
    /* A share sheet is what the primary button is for; where there is none it
       is simply a copy button. Decide per click so the two always agree. */
    els.shareBtn.addEventListener('click', () => {
      if (navigator.share) shareLink(); else copyLink();
    });
    els.editBtn.addEventListener('click', () => {
      if (state.selected === null) return;
      startPicking({ editing: true });
    });
    els.removeBtn.addEventListener('click', removeSelected);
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
      els.startAgainAsk.hidden = true;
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

    els.startAgainBtn.addEventListener('click', askStartAgain);
    els.startAgainCancel.addEventListener('click', closeStartAgain);
    els.startAgainYes.addEventListener('click', startAgain);

    els.toastAction.addEventListener('click', () => {
      if (!toastUndo) return;
      const undo = toastUndo;
      hideToast();
      undo.run();
    });

    els.cardHide.addEventListener('click', () => {
    if (cardPeek()) setCardFull(true);
    else setDetails(false);
  });
  els.cardNames.addEventListener('click', () => {
    if (mobileQuery.matches && state.details) setCardFull(!state.cardFull);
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
      if (event.key === 'Escape' && els.collections.open && !els.startAgainAsk.hidden) {
        closeStartAgain();
        return;
      }
      /* Undo and redo work from anywhere the board is in view — Ctrl+Z and
         Ctrl+Shift+Z (or Ctrl+Y), and Cmd on a Mac. They stay out of the way
         while a dialog or a text field owns the keystroke, so editing a note
         still undoes typing first. */
      const mod = event.ctrlKey || event.metaKey;
      const typing = event.target.closest && event.target.closest('input, textarea, [contenteditable="true"]');
      const inDialog = els.composer.open || els.collections.open;
      if (mod && !event.altKey && !typing && !inDialog) {
        const key = event.key.toLowerCase();
        if (key === 'z' && !event.shiftKey) { undo(); event.preventDefault(); return; }
        if ((key === 'z' && event.shiftKey) || key === 'y') { redo(); event.preventDefault(); return; }
      }
      if (els.composer.open || els.collections.open
        || els.pinForm.contains(event.target)) return;
      if (document.activeElement !== els.viewport && event.target !== els.viewport) return;

      const step = event.shiftKey ? 120 : 44;
      if (event.key === 'ArrowLeft') { state.tx += step; clampPan(); apply(); event.preventDefault(); }
      else if (event.key === 'ArrowRight') { state.tx -= step; clampPan(); apply(); event.preventDefault(); }
      else if (event.key === 'ArrowUp') { state.ty += step; clampPan(); apply(); event.preventDefault(); }
      else if (event.key === 'ArrowDown') { state.ty -= step; clampPan(); apply(); event.preventDefault(); }
      else if (event.key === '+' || event.key === '=') { zoomFromCentre(1.4); event.preventDefault(); }
      else if (event.key === '-') { zoomFromCentre(1 / 1.4); event.preventDefault(); }
      else if (event.key === 'Enter' && !state.pins.length) {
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
      state.editing = false;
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
    setupShareButtons();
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

  boot();
})();
