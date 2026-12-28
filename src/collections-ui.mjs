/**
 * Collections, Save & share, file import/export and sharing.
 */
import {
  baseUrl,
  boardTitle,
  cap,
  centreOn,
  closeCardMenu,
  els,
  endZoomPeek,
  fitBase,
  focusBoard,
  nearestArea,
  relayout,
  render,
  setLabels,
  setPinMode,
  state,
  toast,
  writeHash,
} from './app.js';
import { boardHash, cleanPins, linkIsLong } from './board.mjs';
import { clearHistory } from './history.mjs';
import {
  addCollectionToStore,
  collectionById,
  IMPORTED_COLLECTION_NAME,
  LINK_NAME,
  MAX_COLLECTIONS,
  MAX_NAME,
  mergeIntoStore,
  NEW_NAME,
  readCollections,
  removeFromStore,
  renameInStore,
  restoreToStore,
  savePinsInStore,
  writeCollections,
} from './store.mjs';

/* ---------------------------------------------------------- collections --- */

/* A collection is a named set of pins kept in this browser — and the board you
   are looking at is always one of them. It saves as you edit, so there is no
   separate "save a copy" step to explain: naming something is renaming the
   board you are on. Opening a link makes a collection rather than overwriting
   the current one, because a link is somebody else's board arriving in yours. */
export function currentCollection(store = readCollections()) {
  return state.collectionId ? collectionById(store, state.collectionId) : null;
}

/* Saving can fail because the browser refused the write (quota, private mode)
   or because the collection list is full and a board arrived from a link. Say
   so on the Saved button and in its sheet, and toast once per new problem. */
export let saveProblem = '';
export let remotePending = false;

/** Drop a queued refresh for another tab's change; called when a new link opens. */
export function clearRemotePending() {
  remotePending = false;
}

export function setSaveProblem(kind) {
  const next = kind || '';
  const changed = Boolean(next) && saveProblem !== next;
  saveProblem = next;
  const full = next === 'full';
  const write = next === 'write';
  const removed = next === 'removed';
  els.collectionsWarning.textContent = full
    ? `This collection isn’t in Saved: the ${MAX_COLLECTIONS}-collection list is full. Delete a collection, then make an edit to save it.`
    : write
      ? 'Changes aren’t being saved in this browser. Export a copy so they don’t get lost.'
      : removed
        ? 'This collection was deleted in another tab. Its pins are still here; your next edit saves them as a new collection.'
        : '';
  els.collectionsWarning.hidden = !next;
  els.savedBtn.classList.toggle('has-warning', Boolean(next));
  const label = next ? 'Saved — changes are not being saved' : 'Saved collections — share or manage';
  els.savedBtn.setAttribute('aria-label', label);
  els.savedBtn.title = label;
  if (!changed) return;
  toast(
    full
      ? 'Not saved — the collection list is full'
      : write
        ? 'Couldn’t save in this browser — export a copy'
        : 'Collection removed in another tab — its pins are still here',
  );
}

export function writeStore(store) {
  if (writeCollections(store)) return true;
  setSaveProblem('write');
  return false;
}

/* Make a collection and adopt it. `pins` may be empty — a new collection starts
   with nothing on the board. Nothing already saved is ever evicted to fit it. */
export function addCollection(name, pins, { makeCurrent = true } = {}) {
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
export function saveCurrentCollection() {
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

export const sameBoard = (a, b) => a.length === b.length && boardHash(a, 0) === boardHash(b, 0);

/* Adopt the board the URL describes. A link for a board we already hold opens
   that collection rather than making a duplicate, so reloading and following
   the same link twice are both harmless. A full list keeps the link's board on
   screen without evicting anything; its first edit will save it as a new
   collection once room exists. */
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
export function syncFromOtherTab() {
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
  state.moving = false;
  state.editingIndex = null;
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

export let collectionsUndo = null;
export let collectionsUndoTimer = 0;
export let collectionsStatusTimer = 0;
export let renameId = null;
export let openMenuId = null;
export let deleteArmedId = null;
export let deleteArmTimer = 0;

/** Forget inline rename, open menu and armed delete when the sheet closes. */
export function resetSheetEditors() {
  renameId = null;
  openMenuId = null;
  deleteArmedId = null;
}

export function clearCollectionsUndo() {
  collectionsUndo = null;
  clearTimeout(collectionsUndoTimer);
  els.collectionsUndo.hidden = true;
  els.collectionsUndo.textContent = '';
}

export function setCollectionsStatus(text, { keepUndo = false } = {}) {
  clearTimeout(collectionsStatusTimer);
  els.collectionsStatusText.textContent = text || '';
  if (!keepUndo) clearCollectionsUndo();
}

export function flashCollectionsStatus(text, options) {
  setCollectionsStatus(text, options);
  collectionsStatusTimer = setTimeout(() => {
    els.collectionsStatusText.textContent = '';
  }, 3000);
}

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
  flashCollectionsStatus(`Restored “${entry.name}”.`);
}

export const pinCount = (entry) => `${entry.pins.length} ${entry.pins.length === 1 ? 'pin' : 'pins'}`;

export const createdDate = (ts) => {
  if (!ts) return '';
  return new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

export function rowShareButton(entry) {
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
  if (!els.collections.open) return;
  for (const item of els.collectionList.querySelectorAll('.collec')) {
    if (!item.querySelector('.collec__inline')) continue;
    item.classList.remove('is-compact');
    const name = item.querySelector('.collec__name');
    const meta = item.querySelector('.collec__meta');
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

export function renderCollections() {
  const store = readCollections();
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
        if (event.key === 'Enter') {
          event.preventDefault();
          finish(true);
        } else if (event.key === 'Escape') {
          event.preventDefault();
          finish(false);
        }
      });
      input.addEventListener('blur', () => finish(true));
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
    const meta = document.createElement('span');
    meta.className = 'collec__meta';
    meta.textContent = `${pinCount(entry)} · ${createdDate(entry.createdAt)}`;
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

export function renameCollection(entry, value) {
  const name = String(value || '')
    .trim()
    .slice(0, MAX_NAME);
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

export function requestDeleteCollection(entry) {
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
export function loadCurrentOrEmpty() {
  const current = currentCollection();
  state.pins = current ? current.pins.map((pin) => ({ ...pin })) : [];
  state.selected = state.pins.length ? 0 : null;
  state.draft = null;
  state.moving = false;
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

export function duplicateCollection() {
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

export function openCollections() {
  closeCardMenu();
  renameId = null;
  openMenuId = null;
  deleteArmedId = null;
  els.newCollectionForm.hidden = true;
  els.newCollectionName.value = '';
  setCollectionsStatus('');
  renderCollections();
  els.collections.showModal();
  fitCollectionRows();
  els.collections.focus({ preventScroll: true });
}

/* ------------------------------------------------------------- files --- */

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
  downloadText(
    'pin-share-all.json',
    JSON.stringify(
      {
        app: 'pin-share',
        version: 2,
        collections: store.items,
        current: store.current,
        board: state.pins.map((pin) => ({ ...pin })),
        selected: state.selected,
        prefs: { labels: state.labels, pinMode: state.pinMode },
      },
      null,
      2,
    ),
  );
  flashCollectionsStatus('Exported everything.');
}

/* Add incoming collections without evicting anything. A changed version under
   an id already held arrives as a numbered imported copy; the file's entries
   that do not fit are reported and remain available to import again later. */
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
export function applyImport(data) {
  const incoming = Array.isArray(data?.collections) ? data.collections : Array.isArray(data?.sets) ? data.sets : [];
  const merged = mergeCollections(incoming);
  if (merged.failed) return;

  let boardText = '';
  let boardNote = '';
  if (data && Array.isArray(data.board) && data.board.length) {
    const pins = cleanPins(data.board);
    if (pins.length) {
      const selected =
        typeof data.selected === 'number' && data.selected >= 0 && data.selected < pins.length ? data.selected : 0;
      const addedBoard = addCollection(IMPORTED_COLLECTION_NAME, pins);
      if (!addedBoard.ok) {
        boardNote =
          addedBoard.reason === 'full'
            ? ' The file’s collection was skipped because the list is full.'
            : ' The file’s collection could not be saved.';
      } else {
        clearHistory();
        state.pins = addedBoard.entry.pins.map((pin) => ({ ...pin }));
        state.selected = selected;
        state.details = true;
        state.cardView = 'details';
        state.draft = null;
        state.moving = false;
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

  if (data?.prefs && typeof data.prefs === 'object') {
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
    parts.push(
      `${merged.copied} changed ${merged.copied === 1 ? 'version' : 'versions'} kept as ${merged.copied === 1 ? 'an imported copy' : 'imported copies'}`,
    );
  }
  if (boardText) parts.push('opened its collection');
  if (merged.identical) {
    parts.push(
      `${merged.identical} unchanged ${merged.identical === 1 ? 'collection was' : 'collections were'} already here`,
    );
  }
  if (merged.skippedFull) {
    parts.push(`${merged.skippedFull} skipped because the ${MAX_COLLECTIONS}-collection list is full`);
  }
  if (merged.skippedInvalid) {
    parts.push(
      `${merged.skippedInvalid} unreadable ${merged.skippedInvalid === 1 ? 'entry was' : 'entries were'} ignored`,
    );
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
export function remoteCopyContext() {
  const remote =
    remotePending && state.collectionId !== null ? collectionById(readCollections(), state.collectionId) : null;
  const separateCopy = Boolean(remote && !sameBoard(remote.pins, state.pins));
  if (remotePending) remotePending = false;
  return { remote, separateCopy };
}

export function saveBoardEdit(separateCopy, remote) {
  if (!separateCopy) {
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

export function shareTextFor(pins) {
  const count = pins.length;
  if (count > 1) return `${count} pins on The Climbing Works plan`;
  if (!count) return 'The Climbing Works plan';
  const pin = pins[0];
  const area = cap(nearestArea(pin.x, pin.y));
  return pin.caption ? `${pin.caption} - ${area}, The Climbing Works` : `${area} - The Climbing Works`;
}

/* Share a saved collection's board without switching to it. The current
   collection uses the board on screen so an unsaved edit travels too. */
export async function shareCollection(entry) {
  const current = entry.id === state.collectionId;
  const pins = current ? state.pins : entry.pins;
  const url = current ? urlFor(pins) : `${baseUrl()}${boardHash(pins, null)}`;
  const text = shareTextFor(pins);
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Works Pins', text, url });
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
  flashCollectionsStatus(linkIsLong(url) ? 'Link copied — it’s long, some apps may truncate it.' : 'Link copied.');
}

export function urlFor(pins) {
  return `${baseUrl()}${boardHash(pins, state.selected)}`;
}

export async function copyText(text) {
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
