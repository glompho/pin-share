import { els } from './core.mjs';
import { MAX_COLLECTIONS } from './store.mjs';
/**
 * Toasts, clipboard copy and the saved-state warning. Depends only on DOM/state.
 *
 * @typedef {{ label: string, run: () => void }} ToastAction
 * @typedef {{ el: HTMLElement, timer: number }} OlderToast
 */
export let toastTimer = 0;

/** @type {ToastAction | null} */
export let toastUndo = null;

const MAX_TOASTS = 3;
const UNDO_MS = 6000;
const NOTICE_MS = 2800;
let toastDeadline = 0;

/** @type {OlderToast[]} */
const olderToasts = [];

/**
 * Modal dialogs live in the browser's top layer, above any z-index, so a toast
 * shown while one is open must sit inside it to stay visible and clickable.
 *
 * @returns {Element}
 */
function toastHost() {
  const open = document.querySelectorAll('dialog[open]');
  return open[open.length - 1] || document.body;
}

function placeToast() {
  const host = toastHost();
  if (els.toastStack.parentElement === host) return;
  host.append(els.toastStack);
  if (host instanceof HTMLDialogElement) {
    host.addEventListener(
      'close',
      () => {
        if (els.toastStack.parentElement === host) document.body.append(els.toastStack);
      },
      { once: true },
    );
  }
}

/** @param {OlderToast} entry */
function removeOlderToast(entry) {
  clearTimeout(entry.timer);
  const index = olderToasts.indexOf(entry);
  if (index !== -1) olderToasts.splice(index, 1);
  entry.el.remove();
}

/* A new toast takes the main slot, but a toast that is still on screen moves
   into the short stack beneath it rather than disappearing. Its Undo stays
   clickable until its own time runs out. */
function demoteActiveToast() {
  if (!els.toast.classList.contains('is-on')) return;
  const remaining = toastDeadline - Date.now();
  if (remaining <= 0) return;
  const text = els.toastText.textContent || '';
  const undo = toastUndo;
  const el = document.createElement('div');
  el.className = 'toast toast--older is-on';
  const textEl = document.createElement('span');
  textEl.className = 'toast__text';
  textEl.textContent = text;
  el.append(textEl);
  if (undo) {
    const action = document.createElement('button');
    action.type = 'button';
    action.className = 'toast__action';
    action.textContent = undo.label;
    el.append(action);
  }
  /** @type {OlderToast} */
  const entry = { el, timer: 0 };
  const action = el.querySelector('.toast__action');
  if (action && undo) {
    action.addEventListener('click', () => {
      removeOlderToast(entry);
      undo.run();
    });
  }
  els.toast.after(el);
  olderToasts.unshift(entry);
  while (olderToasts.length > MAX_TOASTS - 1) {
    const oldest = olderToasts.pop();
    if (oldest) removeOlderToast(oldest);
  }
  entry.timer = setTimeout(() => removeOlderToast(entry), remaining);
}

export function hideToast() {
  clearTimeout(toastTimer);
  toastTimer = 0;
  toastDeadline = 0;
  els.toast.classList.remove('is-on');
  els.toastAction.hidden = true;
  els.toastAction.textContent = '';
  toastUndo = null;
}

/**
 * @param {string} message
 * @param {ToastAction | null} [undo]
 */
export function toast(message, undo = null) {
  placeToast();
  demoteActiveToast();
  /* A failed save must not disappear under the next cheerful message. */
  const suffix = saveProblem && !/sav(?:e|ed|ing)/i.test(message) ? ' · Not saved' : '';
  els.toastText.textContent = `${message}${suffix}`;
  toastUndo = undo;
  els.toastAction.hidden = !undo;
  els.toastAction.textContent = undo ? undo.label : '';
  els.toast.classList.add('is-on');
  clearTimeout(toastTimer);
  const duration = undo ? UNDO_MS : NOTICE_MS;
  toastDeadline = Date.now() + duration;
  toastTimer = setTimeout(hideToast, duration);
}

/* Saving can fail because the browser refused the write (quota, private mode)
   or because the collection list is full and a board arrived from a link. Say
   so on the Saved button and in its sheet, and toast once per new problem. */
export let saveProblem = '';

/** @param {string | null | undefined} kind */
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

/**
 * @param {string} text
 * @returns {Promise<boolean>}
 */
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
