// @ts-check
/**
 * Saved collections sheet: list rows, rename, delete/undo, files and sharing.
 *
 * @typedef {import('./types.js').Collection} Collection
 * @typedef {import('./types.js').Pin} Pin
 * @typedef {{ entry: Collection, index: number }} CollectionsUndo
 * @typedef {{ keepUndo?: boolean }} StatusOptions
 */
import { boardHash, colourFor, linkIsLong, linkLengthNotice } from './board.mjs';
import {
  areaNameAt,
  baseUrl,
  cap,
  circuitKey,
  clearEditingState,
  els,
  lookFor,
  resetLoadedBoardState,
  state,
  writeHash,
} from './core.mjs';
import { rememberDialogOpener, restoreDialogFocus } from './dialog-focus.mjs';
import { copyText, saveProblem, setSaveProblem, toast } from './feedback.mjs';
import { describeImport, exportPayload, parseImportFile } from './files.mjs';
import { clearHistory } from './history.mjs';
import { wireInlineRename } from './inline-rename.mjs';
import {
  addCollection,
  currentCollection,
  formatCreatedDate,
  formatFullDate,
  pinCount,
  renameStoredCollection,
  sameBoard,
  sameBoardState,
  saveCurrentCollection,
  writeStore,
} from './persistence.mjs';
import { posterFileName } from './poster.mjs';
import { downloadBlob, exportPoster, posterPreview, printPoster } from './poster-ui.mjs';
import { qrSvg } from './qr.mjs';
import {
  centreOn,
  closeCardMenu,
  endZoomPeek,
  fitBase,
  focusBoard,
  relayout,
  render,
  renderBoardNote,
  setLabels,
  setPinMode,
} from './runtime.mjs';
import {
  collectionById,
  IMPORTED_COLLECTION_NAME,
  LINK_NAME,
  MAX_COLLECTIONS,
  MAX_NAME,
  mergeIntoStore,
  NEW_NAME,
  readCollections,
  removeFromStore,
  restoreToStore,
} from './store.mjs';
export let remotePending = false;

/** Drop a queued refresh for another tab's change; called when a new link opens. */
export function clearRemotePending() {
  remotePending = false;
}

/* Adopt the board the URL describes. A link for a board we already hold opens
   that collection rather than making a duplicate, so reloading and following
   the same link twice are both harmless. A full list keeps the link's board on
   screen without evicting anything; its first edit will save it as a new
   collection once room exists. */
/**
 * @param {Pin[]} pins
 * @param {number} selected
 * @returns {{ ok: true, entry: Collection } | { ok: false, reason?: string }}
 */
export function adoptHashBoard(pins, selected) {
  state.detached = null;
  const store = readCollections();
  const active = state.collectionId ? collectionById(store, state.collectionId) : collectionById(store, store.current);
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
  if (!added.ok || !added.entry) {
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
export function syncFromOtherTab() {
  const store = readCollections();
  if (els.collections.open && !renameId) renderCollections();

  if (state.collectionId === null) {
    /* If another tab undoes its deletion while this board is still untouched,
       rejoin the restored collection instead of making a duplicate on the
       next edit. If this tab has edited in the meantime, leave it detached. */
    const away = state.detached;
    const back = away ? collectionById(store, away.id) : null;
    if (away && back && away.print === boardHash(state.pins, 0) && sameBoardState(back.pins, state.pins)) {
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
  if (sameBoardState(entry.pins, state.pins)) {
    renderBoardNote();
    return;
  }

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
  clearEditingState();
  state.cardView = 'details';
  clearHistory();
  writeHash(state.pins);
  render();
  relayout();
  toast(`Updated “${entry.name}” from another tab`);
}

export function flushRemoteChange() {
  if (!remotePending || els.composer.open || state.picking) return;
  remotePending = false;
  syncFromOtherTab();
}

/** @type {CollectionsUndo | null} */
export let collectionsUndo = null;

export let collectionsUndoTimer = 0;

export let collectionsStatusTimer = 0;

/** @type {string | null} */
export let renameId = null;

/** @type {string | null} */
export let openMenuId = null;

/** @type {string | null} */
export let deleteArmedId = null;

export let deleteArmTimer = 0;

let aboutView = false;
let aboutScrollTop = 0;

/** @type {Collection | null} */
let shareEntry = null;

let shareBusy = false;

/** @type {'png'|'svg'|'link'} */
let shareFormat = 'png';

let shareWithNotes = true;

/** @type {Map<boolean, import('./poster-ui.mjs').PosterPreview>} */
const sharePreviews = new Map();

/** @type {Set<string>} */
let shareCircuits = new Set();

/**
 * Per-collection share setup remembered while this page stays open.
 * @type {Map<string, { format: 'png'|'svg'|'link', withNotes: boolean, circuits: Set<string> }>}
 */
const shareMemory = new Map();

function syncDialogLabel() {
  els.collections.setAttribute('aria-labelledby', aboutView ? 'aboutTitle' : 'collectionsTitle');
}

/** Put the sheet back on its Share & save view without disturbing the list. */
function resetCollectionsView() {
  aboutView = false;
  els.aboutView.hidden = true;
  els.collectionsView.hidden = false;
  syncDialogLabel();
}

/** Swap Share & save for the About card, keeping the list's scroll place. */
export function showAbout() {
  if (!els.collections.open || aboutView) return;
  if (openMenuId !== null || deleteArmedId !== null) {
    clearTimeout(deleteArmTimer);
    deleteArmTimer = 0;
    openMenuId = null;
    deleteArmedId = null;
    renderCollections();
  }
  aboutScrollTop = els.collectionList.scrollTop;
  aboutView = true;
  els.collectionsView.hidden = true;
  els.aboutView.hidden = false;
  syncDialogLabel();
  els.aboutBackBtn.focus({ preventScroll: true });
}

/** Return from About to Share & save where the list was left. */
export function leaveAbout() {
  if (!aboutView) return false;
  aboutView = false;
  els.aboutView.hidden = true;
  els.collectionsView.hidden = false;
  syncDialogLabel();
  fitCollectionRows();
  els.collectionList.scrollTop = aboutScrollTop;
  els.aboutBtn.focus({ preventScroll: true });
  return true;
}

/** Forget inline rename, open menu and armed delete when the sheet closes. */
export function resetSheetEditors() {
  renameId = null;
  openMenuId = null;
  deleteArmedId = null;
  resetCollectionsView();
}

/* Escape in the Saved sheet backs out of an open row menu or armed delete
   before it closes the whole dialog. Returns true when it consumed the key. */
export function dismissRowState() {
  const rowId = openMenuId ?? deleteArmedId;
  if (rowId === null) return false;
  const hadMenu = openMenuId !== null;
  clearTimeout(deleteArmTimer);
  deleteArmTimer = 0;
  openMenuId = null;
  deleteArmedId = null;
  renderCollections();
  if (hadMenu) {
    focusCollectionControl(rowId, ['.collec__more', '.collec__body']);
  } else {
    focusCollectionControl(rowId, ['.collec__inline .collec__delete', '.collec__more', '.collec__body']);
  }
  return true;
}

export function clearCollectionsUndo() {
  collectionsUndo = null;
  clearTimeout(collectionsUndoTimer);
  els.collectionsUndo.hidden = true;
  els.collectionsUndo.textContent = '';
}

/**
 * @param {string} text
 * @param {StatusOptions} [options]
 */
export function setCollectionsStatus(text, { keepUndo = false } = {}) {
  clearTimeout(collectionsStatusTimer);
  els.collectionsStatusText.textContent = text || '';
  if (!keepUndo) clearCollectionsUndo();
}

/**
 * @param {string} text
 * @param {StatusOptions} [options]
 */
export function flashCollectionsStatus(text, options) {
  setCollectionsStatus(text, options);
  collectionsStatusTimer = setTimeout(() => {
    els.collectionsStatusText.textContent = '';
  }, 3000);
}

/**
 * @param {Collection} entry
 * @param {number} index
 */
export function showCollectionsUndo(entry, index) {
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

export function undoDeleteCollection() {
  if (!collectionsUndo) return;
  const { entry, index } = collectionsUndo;
  const restored = restoreToStore(readCollections(), entry, index);
  if (!restored.ok) {
    renderCollections();
    /* Keep the Undo affordance: after freeing a slot, the same restore can
       be tried again while the token is still on screen. */
    flashCollectionsStatus(
      restored.reason === 'full'
        ? `Couldn’t restore “${entry.name}”: the ${MAX_COLLECTIONS}-collection list is full.`
        : `“${entry.name}” is already saved again.`,
      { keepUndo: true },
    );
    return;
  }
  if (!writeStore(restored.store)) {
    flashCollectionsStatus(`Couldn’t restore “${entry.name}” — try again.`, { keepUndo: true });
    return;
  }
  clearCollectionsUndo();
  renderCollections();
  focusCollectionControl(entry.id, ['.collec__body']);
  flashCollectionsStatus(`Restored “${entry.name}”.`);
}

/** @param {Collection} entry @returns {HTMLButtonElement} */
export function rowShareButton(entry) {
  const share = document.createElement('button');
  share.type = 'button';
  share.className = 'collec__act collec__share';
  share.textContent = 'Share';
  share.setAttribute('aria-label', `Share ${entry.name}`);
  share.setAttribute('aria-haspopup', 'dialog');
  share.addEventListener('click', () => {
    if (openMenuId !== null || deleteArmedId !== null) {
      openMenuId = null;
      deleteArmedId = null;
      renderCollections();
    }
    openShareCard(entry);
  });
  return share;
}

/** @param {boolean} on */
function setShareCardBusy(on) {
  shareBusy = on;
  els.shareCard.setAttribute('aria-busy', String(on));
  els.shareGoBtn.disabled = on;
  els.shareCopyBtn.disabled = on;
  els.sharePrintBtn.disabled = on;
  els.shareLinkQr.disabled = on;
  els.shareCircuitsAll.disabled = on;
  for (const button of els.shareCard.querySelectorAll('[data-share-tab], [data-share-notes], [data-share-circuit]')) {
    if (button instanceof HTMLButtonElement) button.disabled = on;
  }
}

function clearSharePreviews() {
  for (const preview of sharePreviews.values()) URL.revokeObjectURL(preview.url);
  sharePreviews.clear();
  els.sharePreviewImg.removeAttribute('src');
}

/**
 * @param {Collection} entry
 * @returns {Pin[]}
 */
function sourcePinsFor(entry) {
  return entry.id === state.collectionId ? state.pins : entry.pins;
}

function rememberShareSetup() {
  if (!shareEntry) return;
  shareMemory.set(shareEntry.id, {
    format: shareFormat,
    withNotes: shareWithNotes,
    circuits: new Set(shareCircuits),
  });
}

/**
 * @param {Collection} entry
 * @returns {{ key: string, label: string, bg: string, count: number }[]}
 */
function shareCircuitOptions(entry) {
  /** @type {Map<string, { key: string, label: string, bg: string, count: number }>} */
  const chips = new Map();
  for (const pin of sourcePinsFor(entry)) {
    const key = circuitKey(pin.colour);
    const existing = chips.get(key);
    if (existing) existing.count += 1;
    else {
      const look = lookFor(colourFor(pin.colour));
      chips.set(key, { key, label: look.label, bg: look.bg, count: 1 });
    }
  }
  return [...chips.values()];
}

/**
 * @param {Collection} entry
 * @returns {Pin[]}
 */
function includedPinsFor(entry) {
  return sourcePinsFor(entry).filter((pin) => shareCircuits.has(circuitKey(pin.colour)));
}

/**
 * @param {Collection} entry
 * @param {boolean} withNotes
 * @returns {Pin[]}
 */
function pinsForShare(entry, withNotes) {
  const source = includedPinsFor(entry);
  return withNotes ? source : source.map((pin) => ({ ...pin, caption: '' }));
}

/**
 * @param {Collection} entry
 * @param {boolean} withNotes
 * @returns {string}
 */
function shareLinkFor(entry, withNotes) {
  const pins = pinsForShare(entry, withNotes);
  const current = entry.id === state.collectionId;
  return current ? urlFor(pins) : `${baseUrl()}${boardHash(pins, null)}`;
}

/**
 * @param {Collection} entry
 * @param {boolean} withNotes
 * @returns {import('./poster-ui.mjs').PosterPreview}
 */
function previewFor(entry, withNotes) {
  const cached = sharePreviews.get(withNotes);
  if (cached) return cached;
  const preview = posterPreview(entry, {
    withNotes,
    link: shareLinkFor(entry, withNotes),
    pins: includedPinsFor(entry),
  });
  sharePreviews.set(withNotes, preview);
  return preview;
}

/**
 * @param {number} bytes
 * @returns {string}
 */
function approxFileSize(bytes) {
  if (bytes >= 1024 * 1024) return `~${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `~${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** @returns {string} */
function shareHintText() {
  if (shareFormat === 'link') {
    return shareWithNotes
      ? 'Link to this collection, with its notes.'
      : 'Link to this collection, with the notes left out.';
  }
  return shareWithNotes
    ? 'Poster with the plan, pins, title, date and numbered notes.'
    : 'Just the map and pins — no header, footer or sidebar.';
}

function renderShareCircuits() {
  if (!shareEntry) return;
  const options = shareCircuitOptions(shareEntry);
  const multiple = options.length > 1;
  els.shareCircuits.hidden = !multiple;
  if (!multiple) {
    els.shareCircuitChips.replaceChildren();
    els.shareCircuitsAll.hidden = true;
    return;
  }
  const frag = document.createDocumentFragment();
  for (const option of options) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'share-circuit-chip';
    button.dataset.shareCircuit = option.key;
    const active = shareCircuits.has(option.key);
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute(
      'aria-label',
      active ? `Exclude ${option.label} pins (${option.count})` : `Include ${option.label} pins (${option.count})`,
    );
    const disc = document.createElement('span');
    disc.className = 'share-circuit-chip__disc';
    disc.setAttribute('aria-hidden', 'true');
    disc.style.setProperty('--pin-bg', option.bg);
    const text = document.createElement('span');
    text.textContent = `${option.label} ${option.count}`;
    button.append(disc, text);
    button.addEventListener('click', () => toggleShareCircuit(option.key));
    frag.append(button);
  }
  els.shareCircuitChips.replaceChildren(frag);
  els.shareCircuitsAll.hidden = shareCircuits.size === options.length;
}

/**
 * @param {string} key
 * @returns {void}
 */
export function toggleShareCircuit(key) {
  if (shareBusy || !shareEntry) return;
  const options = shareCircuitOptions(shareEntry);
  if (options.length <= 1) return;
  if (shareCircuits.has(key)) {
    if (shareCircuits.size === 1) {
      els.shareCardStatus.textContent = 'Keep at least one circuit included.';
      return;
    }
    shareCircuits.delete(key);
  } else {
    shareCircuits.add(key);
  }
  rememberShareSetup();
  els.shareCardStatus.textContent = '';
  clearSharePreviews();
  renderShareCard();
}

export function includeAllShareCircuits() {
  if (shareBusy || !shareEntry) return;
  shareCircuits = new Set(shareCircuitOptions(shareEntry).map((option) => option.key));
  rememberShareSetup();
  els.shareCardStatus.textContent = '';
  clearSharePreviews();
  renderShareCard();
}

function renderShareCard() {
  if (!shareEntry) return;
  renderShareCircuits();
  for (const button of els.shareCard.querySelectorAll('[data-share-tab]')) {
    const selected = button.getAttribute('data-share-tab') === shareFormat;
    button.classList.toggle('is-selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  }
  for (const button of els.shareCard.querySelectorAll('[data-share-notes]')) {
    const selected = (button.getAttribute('data-share-notes') === 'true') === shareWithNotes;
    button.classList.toggle('is-selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  }
  els.shareCardHint.textContent = shareHintText();
  els.shareGoBtn.textContent =
    shareFormat === 'link' ? 'Share link' : shareFormat === 'svg' ? 'Share SVG' : 'Share PNG';
  els.shareCopyBtn.hidden = shareFormat !== 'link';
  const isImage = shareFormat !== 'link';
  els.sharePreviewImage.hidden = !isImage;
  els.shareLinkPreview.hidden = isImage;
  if (isImage) {
    /* Generate both notes variants as soon as an image format is chosen, so
       the preview is ready and switching notes is instant. */
    const current = previewFor(shareEntry, shareWithNotes);
    previewFor(shareEntry, !shareWithNotes);
    els.sharePreviewImg.src = current.url;
    els.sharePreviewImg.alt = `Preview of ${shareEntry.name} with${shareWithNotes ? '' : 'out'} notes`;
    const png = `PNG ${approxFileSize(current.pngEstimateBytes)}`;
    const svg = `SVG ${approxFileSize(current.svgBytes)}`;
    els.shareFileSize.classList.remove('is-warning');
    els.shareFileSize.textContent = `Approx file size: ${shareFormat === 'svg' ? `${svg} · ${png}` : `${png} · ${svg}`}`;
  } else {
    els.sharePreviewImg.removeAttribute('src');
    els.sharePreviewImg.alt = '';
    const link = shareLinkFor(shareEntry, shareWithNotes);
    els.shareLinkText.textContent = link;
    const qrLabel = `QR code for ${shareEntry.name} with${shareWithNotes ? '' : 'out'} notes`;
    const qr = qrSvg(link, { label: qrLabel });
    els.shareLinkQr.innerHTML = qr;
    els.shareLinkQr.hidden = !qr;
    els.shareLinkQr.setAttribute('aria-label', `Download ${qrLabel}`);
    els.shareLinkQr.title = `Download ${qrLabel}`;
    const long = linkIsLong(link);
    els.shareFileSize.classList.toggle('is-warning', long);
    els.shareFileSize.textContent = linkLengthNotice(link);
  }
}

/** @param {'png'|'svg'|'link'} format */
export function setShareFormat(format) {
  if (shareBusy || !shareEntry) return;
  if (format !== 'png' && format !== 'svg' && format !== 'link') return;
  if (shareFormat === format) return;
  shareFormat = format;
  rememberShareSetup();
  els.shareCardStatus.textContent = '';
  renderShareCard();
}

/** @param {boolean} withNotes */
export function setShareNotes(withNotes) {
  if (shareBusy || !shareEntry) return;
  const notes = Boolean(withNotes);
  if (shareWithNotes === notes) return;
  shareWithNotes = notes;
  rememberShareSetup();
  els.shareCardStatus.textContent = '';
  renderShareCard();
}

/** @param {string|null} id @returns {HTMLElement|null} */
function collectionRow(id) {
  if (!id) return null;
  const row = [...els.collectionList.querySelectorAll('.collec')].find(
    (item) => item instanceof HTMLElement && item.dataset.id === id,
  );
  return row instanceof HTMLElement ? row : null;
}

/**
 * @param {string|null} id
 * @param {string[]} selectors
 * @returns {boolean}
 */
function focusCollectionControl(id, selectors) {
  const row = collectionRow(id);
  if (!row) return false;
  for (const selector of selectors) {
    const control = row.querySelector(selector);
    if (control instanceof HTMLElement && control.getClientRects().length > 0 && !control.closest('[hidden]')) {
      control.focus({ preventScroll: true });
      return true;
    }
  }
  return false;
}

/** @param {string} id @returns {Element} */
function shareRowFallback(id) {
  const opened = focusCollectionControl(id, [
    '.collec__inline .collec__share',
    '.collec__menu .collec__share',
    '.collec__more',
    '.collec__body',
  ]);
  return opened ? (document.activeElement ?? els.savedBtn) : els.savedBtn;
}

/** @param {Collection} entry */
export function openShareCard(entry) {
  clearSharePreviews();
  shareEntry = entry;
  const remembered = shareMemory.get(entry.id);
  shareFormat = remembered?.format ?? 'png';
  shareWithNotes = remembered?.withNotes ?? true;
  const circuitKeys = shareCircuitOptions(entry).map((option) => option.key);
  const activeFilter = entry.id === state.collectionId ? state.circuitFilter : null;
  if (activeFilter && circuitKeys.includes(activeFilter)) {
    shareCircuits = new Set([activeFilter]);
  } else if (remembered?.circuits.size) {
    const restored = circuitKeys.filter((key) => remembered.circuits.has(key));
    shareCircuits = new Set(restored.length ? restored : circuitKeys);
  } else {
    shareCircuits = new Set(circuitKeys);
  }
  els.shareCardTitle.textContent = entry.name;
  els.shareCardStatus.textContent = '';
  setShareCardBusy(false);
  renderShareCard();
  if (!els.shareCard.open) {
    rememberDialogOpener(els.shareCard, () => shareRowFallback(entry.id));
    els.shareCard.showModal();
  }
  const tab = els.shareCard.querySelector('[data-share-tab="png"]');
  if (tab instanceof HTMLElement) tab.focus({ preventScroll: true });
}

export function closeShareCard() {
  if (els.shareCard.open) els.shareCard.close();
  clearSharePreviews();
  shareEntry = null;
  restoreDialogFocus(els.shareCard);
}

/** Clean up after the dialog closes (for Esc / native close events). */
export function resetShareCard() {
  if (els.shareCard.open) return;
  clearSharePreviews();
  shareEntry = null;
  restoreDialogFocus(els.shareCard);
}

/**
 * Copy the currently previewed link from the Link tab and confirm in a toast.
 *
 * @returns {Promise<void>}
 */
export async function copyShareLink() {
  if (shareBusy || !shareEntry) return;
  const url = shareLinkFor(shareEntry, shareWithNotes);
  const ok = await copyText(url);
  if (!ok) {
    els.shareCardStatus.textContent = 'Couldn’t copy the link — select the address bar.';
    return;
  }
  els.shareCardStatus.textContent = '';
  toast(linkIsLong(url) ? 'Link copied — it’s long, some apps may truncate it.' : 'Link copied.');
}

/**
 * Download the current Link tab QR code on its own as an SVG.
 *
 * @returns {void}
 */
export function downloadShareQr() {
  if (shareBusy || !shareEntry) return;
  const link = shareLinkFor(shareEntry, shareWithNotes);
  const label = `QR code for ${shareEntry.name} with${shareWithNotes ? '' : 'out'} notes`;
  const svg = qrSvg(link, { label });
  if (!svg) {
    els.shareCardStatus.textContent = 'Link is too long for a QR code.';
    return;
  }
  const filename = posterFileName(shareEntry.name, 'svg').replace(/\.svg$/, '-qr.svg');
  downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), filename);
  els.shareCardStatus.textContent = 'Saved QR code.';
}

/** Print the current poster selection, or open Save as PDF via the print dialog. */
export function printShareCard() {
  if (shareBusy || !shareEntry) return;
  printPoster(shareEntry, {
    withNotes: shareWithNotes,
    link: shareLinkFor(shareEntry, shareWithNotes),
    pins: includedPinsFor(shareEntry),
  });
}

/**
 * Run the chosen share card action: the board link, or a PNG/SVG poster with
 * notes, or the map-only variant without notes.
 *
 * @param {'link'|'png'|'svg'} [kind]
 * @param {boolean} [withNotes]
 * @returns {Promise<void>}
 */
export async function runShareOption(kind = shareFormat, withNotes = shareWithNotes) {
  if (shareBusy) return;
  const entry = shareEntry;
  if (!entry) return;
  if (kind === 'link') {
    closeShareCard();
    await shareCollection(entry, Boolean(withNotes));
    return;
  }
  const format = kind === 'svg' ? 'svg' : 'png';
  const notes = Boolean(withNotes);
  setShareCardBusy(true);
  els.shareCardStatus.textContent = format === 'svg' ? 'Making SVG…' : 'Making PNG…';
  try {
    const status = await exportPoster(entry, {
      format,
      withNotes: notes,
      shareText: shareTextFor(pinsForShare(entry, notes)),
      link: shareLinkFor(entry, notes),
      pins: includedPinsFor(entry),
    });
    els.shareCardStatus.textContent = status;
  } catch {
    els.shareCardStatus.textContent = 'Couldn’t make the image — try again.';
  } finally {
    setShareCardBusy(false);
  }
}

/** @param {Collection} entry @returns {HTMLButtonElement} */
export function rowRenameButton(entry) {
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

/** @param {Collection} entry @returns {HTMLButtonElement} */
export function rowDeleteButton(entry) {
  const armed = deleteArmedId === entry.id;
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = `collec__act collec__delete${armed ? ' is-armed' : ''}`;
  remove.textContent = armed ? 'Delete?' : 'Delete';
  remove.setAttribute('aria-label', armed ? `Confirm delete ${entry.name}` : `Delete ${entry.name}`);
  remove.addEventListener('click', () => requestDeleteCollection(entry));
  return remove;
}

/* Show Share, Rename and Delete on the row while the name still fits beside
   them. When it does not, the row switches to the compact form with a ⋯
   button instead, so the actions are always there but only cost a menu when
   needed. */
export function fitCollectionRows() {
  if (!els.collections.open || aboutView) return;
  for (const item of els.collectionList.querySelectorAll('.collec')) {
    if (!item.querySelector('.collec__inline')) continue;
    item.classList.remove('is-compact');
    const name = item.querySelector('.collec__name');
    const meta = item.querySelector('.collec__meta');
    if (!name || !meta) continue;
    const fits = name.scrollWidth <= name.clientWidth + 1 && meta.scrollWidth <= meta.clientWidth + 1;
    item.classList.toggle('is-compact', !fits);
    if (fits && /** @type {HTMLLIElement} */ (item).dataset.id === openMenuId) {
      openMenuId = null;
      deleteArmedId = null;
      const menu = item.querySelector('.collec__menu');
      if (menu) menu.remove();
      const more = item.querySelector('.collec__more');
      if (more) more.setAttribute('aria-expanded', 'false');
    }
  }
}

const SAVED_STATUS_REFRESH_MS = 30000;
let savedStatusTimer = 0;
let updateReady = false;

/* A new offline shell has activated behind this page. Keep the note passive:
   it only appears inside Share & save and never reloads the open board. */
export function markUpdateReady() {
  if (updateReady) return;
  updateReady = true;
  els.collectionsUpdate.hidden = false;
}

/**
 * @param {number} ts
 * @param {number} [now]
 * @returns {string}
 */
export function savedAgo(ts, now = Date.now()) {
  if (!ts) return '';
  const seconds = Math.max(0, Math.floor((now - ts) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`;
  return `on ${formatCreatedDate(ts, now)}`;
}

function updateSavedStatus() {
  const entry = currentCollection();
  let text = '';
  if (!saveProblem) {
    if (entry) {
      const ago = entry.savedAt ? savedAgo(entry.savedAt) : '';
      text = ago ? `Saved ${ago}` : 'Saved';
    } else if (state.pins.length) {
      text = 'Not saved yet';
    }
  }
  els.collectionsSaved.textContent = text;
  els.collectionsSaved.hidden = !text;
}

export function stopSavedStatusTimer() {
  clearInterval(savedStatusTimer);
  savedStatusTimer = 0;
}

function startSavedStatusTimer() {
  stopSavedStatusTimer();
  savedStatusTimer = setInterval(updateSavedStatus, SAVED_STATUS_REFRESH_MS);
}

/* Point someone at the collections list when the warning says to delete one
   to make room. Focus moves to a visible Delete or menu control; nothing is
   deleted until they confirm. */
export function focusDeleteChoice() {
  const rows = [...els.collectionList.querySelectorAll('.collec')];
  if (!rows.length) {
    els.collections.focus({ preventScroll: true });
    return;
  }
  els.collectionList.scrollTop = 0;
  const row = /** @type {HTMLElement} */ (rows[0]);
  /** @param {Element | null | undefined} button @returns {button is HTMLElement} */
  const visible = (button) => button instanceof HTMLElement && button.getClientRects().length > 0;
  const deleteButton = [...row.querySelectorAll('.collec__delete')].find(visible);
  const moreButton = row.querySelector('.collec__more');
  const target = deleteButton || (visible(moreButton) ? moreButton : null);
  if (target instanceof HTMLElement) target.focus({ preventScroll: true });
  else els.collections.focus({ preventScroll: true });
  flashCollectionsStatus('Choose a collection below to delete and make room.');
}

/* Scroll only the list so the sheet itself stays put. */
/** @param {HTMLElement} row */
function scrollRowWithinList(row) {
  const listRect = els.collectionList.getBoundingClientRect();
  const rowRect = row.getBoundingClientRect();
  if (rowRect.top < listRect.top) {
    els.collectionList.scrollTop -= listRect.top - rowRect.top;
  } else if (rowRect.bottom > listRect.bottom) {
    els.collectionList.scrollTop += rowRect.bottom - listRect.bottom;
  }
}

/* With a long Saved list the current collection can sit below the fold when
   the sheet opens or is rebuilt by an import. */
function scrollCurrentCollectionIntoView() {
  if (!els.collections.open) return;
  const row = els.collectionList.querySelector('.collec.is-current');
  if (row instanceof HTMLElement) scrollRowWithinList(row);
}

export function renderCollections() {
  const store = readCollections();
  const list = els.collectionList;
  const keepScroll = els.collections.open ? list.scrollTop : null;
  const keepRowId = openMenuId ?? renameId ?? deleteArmedId;
  const frag = document.createDocumentFragment();

  for (const entry of store.items) {
    const isCurrent = entry.id === state.collectionId;
    const item = document.createElement('li');
    item.className = `collec${isCurrent ? ' is-current' : ''}`;
    item.dataset.id = entry.id;

    if (renameId === entry.id) {
      const input = document.createElement('input');
      input.className = 'collec__rename';
      input.type = 'text';
      input.maxLength = MAX_NAME;
      input.value = entry.name;
      input.autocomplete = 'off';
      input.setAttribute('enterkeyhint', 'done');
      input.setAttribute('aria-label', `Name for ${entry.name}`);
      wireInlineRename(input, {
        onCommit: (value) => {
          renameId = null;
          renameCollection(entry, value);
        },
        onCancel: () => {
          renameId = null;
          renderCollections();
          focusCollectionControl(entry.id, [
            '.collec__inline .collec__rename-act',
            '.collec__menu .collec__rename-act',
            '.collec__more',
            '.collec__body',
          ]);
        },
      });
      item.append(input);
      frag.append(item);
      queueMicrotask(() => {
        input.focus();
        input.select();
      });
      continue;
    }

    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'collec__body';
    open.setAttribute('aria-label', isCurrent ? `Current collection, ${entry.name}` : `Open ${entry.name}`);
    const name = document.createElement('span');
    name.className = 'collec__name';
    name.textContent = entry.name;
    name.title = entry.name;
    const meta = document.createElement('span');
    meta.className = 'collec__meta';
    meta.textContent = `${pinCount(entry)} · ${formatCreatedDate(entry.createdAt)}`;
    meta.title = formatFullDate(entry.createdAt);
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
      const opening = openMenuId !== entry.id;
      openMenuId = opening ? entry.id : null;
      deleteArmedId = null;
      renderCollections();
      if (opening) focusCollectionControl(entry.id, ['.collec__menu .collec__act']);
      else focusCollectionControl(entry.id, ['.collec__more', '.collec__body']);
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

  list.replaceChildren(frag);
  fitCollectionRows();
  if (keepScroll !== null) {
    list.scrollTop = keepScroll;
    if (keepRowId !== null) {
      const keepRow = [...list.querySelectorAll('.collec')].find(
        (item) => /** @type {HTMLElement} */ (item).dataset.id === keepRowId,
      );
      if (keepRow instanceof HTMLElement) scrollRowWithinList(keepRow);
    }
  }
  els.collectionsEmpty.hidden = store.items.length > 0;
  els.duplicateBtn.disabled = !collectionById(store, state.collectionId);
  updateSavedStatus();
  renderBoardNote();
}

/**
 * @param {Collection} entry
 * @param {unknown} value
 */
export function renameCollection(entry, value) {
  const renamed = renameStoredCollection(entry.id, value);
  renderCollections();
  focusCollectionControl(entry.id, [
    '.collec__inline .collec__rename-act',
    '.collec__menu .collec__rename-act',
    '.collec__more',
    '.collec__body',
  ]);
  if (renamed.ok && renamed.entry) flashCollectionsStatus(`Renamed to “${renamed.entry.name}”.`);
}

/** @param {Collection} entry */
export function requestDeleteCollection(entry) {
  if (deleteArmedId !== entry.id) {
    deleteArmedId = entry.id;
    clearTimeout(deleteArmTimer);
    deleteArmTimer = setTimeout(() => {
      const focused =
        document.activeElement instanceof HTMLElement && document.activeElement.classList.contains('collec__delete');
      deleteArmedId = null;
      renderCollections();
      if (focused) {
        focusCollectionControl(entry.id, [
          '.collec__inline .collec__delete',
          '.collec__menu .collec__delete',
          '.collec__more',
          '.collec__body',
        ]);
      }
    }, 4000);
    renderCollections();
    focusCollectionControl(entry.id, ['.collec__inline .collec__delete', '.collec__menu .collec__delete']);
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
  if (!els.collectionsUndo.hidden) els.collectionsUndo.focus({ preventScroll: true });
}

/* Put the active collection on the board, or an empty board when there is no
   saved collection behind it (a full list left a shared link unsaved). */
export function loadCurrentOrEmpty() {
  const current = currentCollection();
  state.pins = current ? current.pins.map((pin) => ({ ...pin })) : [];
  state.selected = state.pins.length ? 0 : null;
  resetLoadedBoardState();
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

/** @param {Collection} entry */
export function switchCollection(entry) {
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

export function collectionLimitMessage() {
  return `You have ${MAX_COLLECTIONS} collections — delete one before adding another.`;
}

export function askNewCollection() {
  els.newCollectionForm.hidden = false;
  els.newCollectionName.value = NEW_NAME;
  els.newCollectionName.focus({ preventScroll: true });
  els.newCollectionName.select();
}

/** @param {{ focus?: boolean }} [options] */
export function closeNewCollection({ focus = true } = {}) {
  els.newCollectionForm.hidden = true;
  els.newCollectionName.value = '';
  if (focus) els.newCollectionBtn.focus({ preventScroll: true });
}

export function newCollection() {
  const name = els.newCollectionName.value.trim().slice(0, MAX_NAME);
  if (!name) {
    setCollectionsStatus('Give the new collection a name.');
    els.newCollectionName.focus({ preventScroll: true });
    return;
  }
  const result = addCollection(name, []);
  if (!result.ok || !result.entry) {
    if (result.reason === 'full') setCollectionsStatus(collectionLimitMessage());
    return;
  }
  setSaveProblem('');
  closeNewCollection({ focus: false });
  els.collections.close();
  loadCurrentOrEmpty();
  toast(`“${result.entry.name}” — drop a pin to start it`);
}

export function duplicateCollection() {
  const current = currentCollection();
  if (!current) return;
  const copy = addCollection(`${current.name} copy`, state.pins);
  if (!copy.ok || !copy.entry) {
    if (copy.reason === 'full') setCollectionsStatus(collectionLimitMessage());
    return;
  }
  setSaveProblem('');
  els.collections.close();
  loadCurrentOrEmpty();
  toast(`Copied to “${copy.entry.name}”`);
}

export function openCollections() {
  closeCardMenu();
  closeShareCard();
  resetCollectionsView();
  renameId = null;
  openMenuId = null;
  deleteArmedId = null;
  els.newCollectionForm.hidden = true;
  els.newCollectionName.value = '';
  setCollectionsStatus('');
  renderCollections();
  rememberDialogOpener(els.collections, () => els.savedBtn);
  els.collections.showModal();
  fitCollectionRows();
  scrollCurrentCollectionIntoView();
  startSavedStatusTimer();
  els.collections.focus({ preventScroll: true });
}

/* ------------------------------------------------------------- files --- */

/**
 * @param {string} filename
 * @param {string} text
 */
export function downloadText(filename, text) {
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

export function exportAll() {
  const store = readCollections();
  const payload = exportPayload({
    store,
    pins: state.pins,
    selected: state.selected,
    labels: state.labels,
    pinMode: state.pinMode,
  });
  downloadText('pin-share-all.json', JSON.stringify(payload, null, 2));
  flashCollectionsStatus('Exported everything.');
}

/* Add incoming collections without evicting anything. A changed version under
   an id already held arrives as a numbered imported copy; the file's entries
   that do not fit are reported and remain available to import again later. */
/**
 * @param {unknown[]} incoming
 * @returns {{
 *   added: number,
 *   copied: number,
 *   identical: number,
 *   skippedFull: number,
 *   skippedInvalid: number,
 *   failed: boolean,
 * }}
 */
export function mergeCollections(incoming) {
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
/** @param {unknown} data */
export function applyImport(data) {
  const parsed = parseImportFile(data);
  const merged = mergeCollections(parsed.incoming);
  if (merged.failed) return;

  let boardText = '';
  let boardNote = '';
  if (parsed.pins.length) {
    const addedBoard = addCollection(IMPORTED_COLLECTION_NAME, parsed.pins);
    if (!addedBoard.ok || !addedBoard.entry) {
      boardNote =
        addedBoard.reason === 'full'
          ? ' The file’s collection was skipped because the list is full.'
          : ' The file’s collection could not be saved.';
    } else {
      clearHistory();
      state.pins = addedBoard.entry.pins.map((pin) => ({ ...pin }));
      state.selected = parsed.selected;
      resetLoadedBoardState();
      writeHash(state.pins);
      els.collections.close();
      render();
      fitBase();
      focusBoard(true);
      boardText = ' and its board';
    }
  }

  if (parsed.prefs.labels !== undefined) setLabels(parsed.prefs.labels);
  if (parsed.prefs.pinMode) setPinMode(parsed.prefs.pinMode);

  renderCollections();
  scrollCurrentCollectionIntoView();
  const said = describeImport(merged, { boardOpened: Boolean(boardText), boardNote });
  const shownBoard = Boolean(boardText);
  if (shownBoard) toast(merged.skippedFull || boardNote ? `${said}.` : said);
  else flashCollectionsStatus(`${said}.`);
}

/** @param {Event} [_event] */
export function handleImportFile(_event) {
  const file = els.importFile.files?.[0];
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

/* Remember whether another tab changed the collection while this edit was
   underway: keep this tab's version in a separate copy rather than writing
   stale pins over the other version. */
/** @returns {{ remote: Collection | null, separateCopy: boolean }} */
export function remoteCopyContext() {
  const remote =
    remotePending && state.collectionId !== null ? collectionById(readCollections(), state.collectionId) : null;
  const separateCopy = Boolean(remote && !sameBoardState(remote.pins, state.pins));
  if (remotePending) remotePending = false;
  return { remote, separateCopy };
}

/**
 * @param {boolean} separateCopy
 * @param {Collection | null} remote
 * @returns {string}
 */
export function saveBoardEdit(separateCopy, remote) {
  if (!separateCopy || !remote) {
    writeHash(state.pins);
    saveCurrentCollection();
    return '';
  }
  const copyBase = `${remote.name} copy`;
  state.collectionId = null;
  state.detached = null;
  state.pendingCollectionName = copyBase;
  writeHash(state.pins);
  saveCurrentCollection();
  const made = currentCollection();
  const copyName = made ? made.name : copyBase;
  return ` — another tab changed “${remote.name}”, so this goes to “${copyName}”`;
}

/**
 * @param {Pin[]} pins
 * @returns {string}
 */
export function shareTextFor(pins) {
  const count = pins.length;
  if (count > 1) return `${count} pins on The Climbing Works plan`;
  if (!count) return 'The Climbing Works plan';
  const pin = pins[0];
  const area = cap(areaNameAt(pin.x, pin.y));
  return pin.caption ? `${pin.caption} - ${area}, The Climbing Works` : `${area} - The Climbing Works`;
}

/* Share a saved collection's board without switching to it. The current
   collection uses the board on screen so an unsaved edit travels too. */
/**
 * @param {Collection} entry
 * @param {boolean} [withNotes]
 * @returns {Promise<void>}
 */
export async function shareCollection(entry, withNotes = true) {
  const pins = pinsForShare(entry, withNotes);
  const url = shareLinkFor(entry, withNotes);
  const text = shareTextFor(pins);
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Works Pins', text, url });
      return;
    } catch (error) {
      if (error && /** @type {{ name?: string }} */ (error).name === 'AbortError') return;
    }
  }
  const ok = await copyText(url);
  if (!ok) {
    toast('Couldn’t copy the link — select the address bar.');
    return;
  }
  toast(linkIsLong(url) ? 'Link copied — it’s long, some apps may truncate it.' : 'Link copied.');
}

/**
 * @param {Pin[]} pins
 * @returns {string}
 */
export function urlFor(pins) {
  return `${baseUrl()}${boardHash(pins, state.selected)}`;
}
