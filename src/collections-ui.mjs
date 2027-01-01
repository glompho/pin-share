// @ts-check
/**
 * Saved collections sheet: list rows, rename, delete/undo, files and sharing.
 *
 * @typedef {import('./types.js').Collection} Collection
 * @typedef {import('./types.js').Pin} Pin
 * @typedef {{ entry: Collection, index: number }} CollectionsUndo
 * @typedef {{ keepUndo?: boolean }} StatusOptions
 */
import { boardHash, copyPins } from './board.mjs';
import { t } from './copy.mjs';
import { CONFIRM_TIMEOUT_MS, clearEditingState, els, resetLoadedBoardState, state, writeHash } from './core.mjs';
import { rememberDialogOpener } from './dialog-focus.mjs';
import { saveProblem, setSaveProblem, toast } from './feedback.mjs';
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
import { closeShareCard, openShareCard } from './share-card.mjs';
import {
  cleanName,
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

let remotePending = false;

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
    state.pins = copyPins(known.pins);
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
  state.pins = copyPins(pins);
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
      toast(t('collections.reconnected', { name: back.name }));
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
    toast(t('collections.changedElsewhere'));
    return;
  }

  state.pins = copyPins(entry.pins);
  if (state.selected !== null) {
    state.selected = state.pins.length ? Math.min(state.selected, state.pins.length - 1) : null;
  }
  clearEditingState();
  state.cardView = 'details';
  clearHistory();
  writeHash(state.pins);
  render();
  relayout();
  toast(t('collections.updatedElsewhere', { name: entry.name }));
}

export function flushRemoteChange() {
  if (!remotePending || els.composer.open || state.picking) return;
  remotePending = false;
  syncFromOtherTab();
}

/** @type {CollectionsUndo | null} */
let collectionsUndo = null;

let collectionsUndoTimer = 0;

let collectionsStatusTimer = 0;

/** @type {string | null} */
let renameId = null;

/** @type {string | null} */
let openMenuId = null;

/** @type {string | null} */
let deleteArmedId = null;

let deleteArmTimer = 0;

const RENAME_FOCUS_SELECTORS = [
  '.collec__inline .collec__rename-act',
  '.collec__menu .collec__rename-act',
  '.collec__more',
  '.collec__body',
];

const DELETE_FOCUS_SELECTORS = [
  '.collec__inline .collec__delete',
  '.collec__menu .collec__delete',
  '.collec__more',
  '.collec__body',
];

let aboutView = false;
let aboutScrollTop = 0;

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
function setCollectionsStatus(text, { keepUndo = false } = {}) {
  clearTimeout(collectionsStatusTimer);
  els.collectionsStatusText.textContent = text || '';
  if (!keepUndo) clearCollectionsUndo();
}

/**
 * @param {string} text
 * @param {StatusOptions} [options]
 */
function flashCollectionsStatus(text, options) {
  setCollectionsStatus(text, options);
  collectionsStatusTimer = setTimeout(() => {
    els.collectionsStatusText.textContent = '';
  }, 3000);
}

/**
 * @param {Collection} entry
 * @param {number} index
 */
function showCollectionsUndo(entry, index) {
  setCollectionsStatus(t('collections.deleted', { name: entry.name }));
  collectionsUndo = { entry, index };
  els.collectionsUndo.textContent = t('common.undo');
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
        ? t('collections.restoreFull', { name: entry.name, max: MAX_COLLECTIONS })
        : t('collections.alreadySaved', { name: entry.name }),
      { keepUndo: true },
    );
    return;
  }
  if (!writeStore(restored.store)) {
    flashCollectionsStatus(t('collections.restoreRetry', { name: entry.name }), { keepUndo: true });
    return;
  }
  clearCollectionsUndo();
  renderCollections();
  focusCollectionControl(entry.id, ['.collec__body']);
  flashCollectionsStatus(t('collections.restored', { name: entry.name }));
}

/** @param {Collection} entry @returns {HTMLButtonElement} */
function rowShareButton(entry) {
  const share = document.createElement('button');
  share.type = 'button';
  share.className = 'collec__act collec__share';
  share.textContent = t('collections.share');
  share.setAttribute('aria-label', t('collections.shareAria', { name: entry.name }));
  share.setAttribute('aria-haspopup', 'dialog');
  share.addEventListener('click', () => {
    if (openMenuId !== null || deleteArmedId !== null) {
      openMenuId = null;
      deleteArmedId = null;
      renderCollections();
    }
    openShareCard(entry, () => shareRowFallback(entry.id));
  });
  return share;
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

/** @param {Collection} entry @returns {HTMLButtonElement} */
function rowRenameButton(entry) {
  const rename = document.createElement('button');
  rename.type = 'button';
  rename.className = 'collec__act collec__rename-act';
  rename.textContent = t('collections.rename');
  rename.setAttribute('aria-label', t('collections.renameAria', { name: entry.name }));
  rename.addEventListener('click', () => {
    openMenuId = null;
    deleteArmedId = null;
    renameId = entry.id;
    renderCollections();
  });
  return rename;
}

/** @param {Collection} entry @returns {HTMLButtonElement} */
function rowDeleteButton(entry) {
  const armed = deleteArmedId === entry.id;
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = `collec__act collec__delete${armed ? ' is-armed' : ''}`;
  remove.textContent = t(armed ? 'card.deleteArmed' : 'collections.delete');
  remove.setAttribute(
    'aria-label',
    t(armed ? 'collections.confirmDeleteAria' : 'collections.deleteAria', { name: entry.name }),
  );
  remove.addEventListener('click', () => requestDeleteCollection(entry));
  return remove;
}

/* Show Share, Rename and Delete on the row while the name still fits beside
   them. When it does not, the row switches to the compact form with a ...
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
function savedAgo(ts, now = Date.now()) {
  if (!ts) return '';
  const seconds = Math.max(0, Math.floor((now - ts) / 1000));
  if (seconds < 60) return t('save.savedJustNow');
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    return minutes === 1 ? t('save.savedMinutesOne') : t('save.savedMinutes', { count: minutes });
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return hours === 1 ? t('save.savedHoursOne') : t('save.savedHours', { count: hours });
  }
  const days = Math.floor(hours / 24);
  if (days < 7) {
    return days === 1 ? t('save.savedDaysOne') : t('save.savedDays', { count: days });
  }
  return t('save.savedOn', { date: formatCreatedDate(ts, now) });
}

function updateSavedStatus() {
  const entry = currentCollection();
  let text = '';
  if (!saveProblem) {
    if (entry) {
      const ago = entry.savedAt ? savedAgo(entry.savedAt) : '';
      text = ago || t('save.saved');
    } else if (state.pins.length) {
      text = t('save.notSavedYet');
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
  flashCollectionsStatus(t('collections.chooseDelete'));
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

/**
 * @param {Collection} entry
 * @param {boolean} isCurrent
 * @returns {HTMLLIElement}
 */
function renderCollectionRow(entry, isCurrent) {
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
    input.setAttribute('aria-label', t('collections.nameForAria', { name: entry.name }));
    wireInlineRename(input, {
      onCommit: (value) => {
        renameId = null;
        renameCollection(entry, value);
      },
      onCancel: () => {
        renameId = null;
        renderCollections();
        focusCollectionControl(entry.id, RENAME_FOCUS_SELECTORS);
      },
    });
    item.append(input);
    queueMicrotask(() => {
      input.focus();
      input.select();
    });
    return item;
  }

  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'collec__body';
  open.setAttribute(
    'aria-label',
    t(isCurrent ? 'collections.currentAria' : 'collections.openAria', { name: entry.name }),
  );
  const name = document.createElement('span');
  name.className = 'collec__name';
  name.textContent = entry.name;
  name.title = entry.name;
  const meta = document.createElement('span');
  meta.className = 'collec__meta';
  meta.textContent = t('collections.rowMeta', {
    pins: pinCount(entry),
    date: formatCreatedDate(entry.createdAt),
  });
  meta.title = formatFullDate(entry.createdAt);
  open.append(name, meta);
  open.addEventListener('click', () => switchCollection(entry));

  item.append(open);

  if (isCurrent) {
    const badge = document.createElement('span');
    badge.className = 'collec__badge';
    badge.textContent = t('collections.currentBadge');
    item.append(badge);
  }

  const inline = document.createElement('div');
  inline.className = 'collec__inline';
  inline.append(rowShareButton(entry), rowRenameButton(entry), rowDeleteButton(entry));
  item.append(inline);

  const more = document.createElement('button');
  more.type = 'button';
  more.className = 'collec__more';
  more.textContent = t('collections.more');
  more.setAttribute('aria-label', t('collections.optionsAria', { name: entry.name }));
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

  return item;
}

function renderCollections() {
  const store = readCollections();
  const list = els.collectionList;
  const keepScroll = els.collections.open ? list.scrollTop : null;
  const keepRowId = openMenuId ?? renameId ?? deleteArmedId;
  const frag = document.createDocumentFragment();

  for (const entry of store.items) {
    frag.append(renderCollectionRow(entry, entry.id === state.collectionId));
  }

  list.replaceChildren(frag);
  fitCollectionRows();
  if (keepScroll !== null) {
    list.scrollTop = keepScroll;
    if (keepRowId !== null) {
      const keepRow = collectionRow(keepRowId);
      if (keepRow) scrollRowWithinList(keepRow);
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
function renameCollection(entry, value) {
  const renamed = renameStoredCollection(entry.id, value);
  renderCollections();
  focusCollectionControl(entry.id, RENAME_FOCUS_SELECTORS);
  if (renamed.ok && renamed.entry) flashCollectionsStatus(t('collections.renamed', { name: renamed.entry.name }));
}

/** @param {Collection} entry */
function requestDeleteCollection(entry) {
  if (deleteArmedId !== entry.id) {
    deleteArmedId = entry.id;
    clearTimeout(deleteArmTimer);
    deleteArmTimer = setTimeout(() => {
      const focused =
        document.activeElement instanceof HTMLElement && document.activeElement.classList.contains('collec__delete');
      deleteArmedId = null;
      renderCollections();
      if (focused) focusCollectionControl(entry.id, DELETE_FOCUS_SELECTORS);
    }, CONFIRM_TIMEOUT_MS);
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
function loadCurrentOrEmpty() {
  const current = currentCollection();
  state.pins = current ? copyPins(current.pins) : [];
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
  if (state.pins.length) toast(t('collections.opened', { name: entry.name }));
}

function collectionLimitMessage() {
  return t('collections.limit', { max: MAX_COLLECTIONS });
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
  const name = cleanName(els.newCollectionName.value);
  if (!name) {
    setCollectionsStatus(t('collections.nameMissing'));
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
  toast(t('collections.startEmpty', { name: result.entry.name }));
}

export function duplicateCollection() {
  const current = currentCollection();
  if (!current) return;
  const copy = addCollection(`${current.name}${t('collection.copySuffix')}`, state.pins);
  if (!copy.ok || !copy.entry) {
    if (copy.reason === 'full') setCollectionsStatus(collectionLimitMessage());
    return;
  }
  setSaveProblem('');
  els.collections.close();
  loadCurrentOrEmpty();
  toast(t('collections.copied', { name: copy.entry.name }));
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
  flashCollectionsStatus(t('collections.exported'));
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
/** @param {unknown} data */
function applyImport(data) {
  const parsed = parseImportFile(data);
  const merged = mergeCollections(parsed.incoming);
  if (merged.failed) return;

  let boardText = '';
  let boardNote = '';
  if (parsed.pins.length) {
    const addedBoard = addCollection(IMPORTED_COLLECTION_NAME, parsed.pins);
    if (!addedBoard.ok || !addedBoard.entry) {
      boardNote = ` ${t(
        addedBoard.reason === 'full' ? 'collections.importBoardSkippedFull' : 'collections.importBoardNotSaved',
      )}`;
    } else {
      clearHistory();
      state.pins = copyPins(addedBoard.entry.pins);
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
      flashCollectionsStatus(t('collections.unreadableFile'));
    }
  };
  reader.onerror = () => flashCollectionsStatus(t('collections.unreadableFile'));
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
  const copyBase = `${remote.name}${t('collection.copySuffix')}`;
  state.collectionId = null;
  state.detached = null;
  state.pendingCollectionName = copyBase;
  writeHash(state.pins);
  saveCurrentCollection();
  const made = currentCollection();
  const copyName = made ? made.name : copyBase;
  return t('save.copySuffix', { remote: remote.name, copy: copyName });
}
