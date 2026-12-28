import { els } from './core.mjs';
import { MAX_COLLECTIONS } from './store.mjs';
/**
 * Toasts, clipboard copy and the saved-state warning. Depends only on DOM/state.
 *
 * @typedef {{ label: string, run: () => void }} ToastAction
 */
export let toastTimer = 0;

/** @type {ToastAction | null} */
export let toastUndo = null;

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
  if (els.toast.parentElement === host) return;
  host.append(els.toast);
  if (host instanceof HTMLDialogElement) {
    host.addEventListener(
      'close',
      () => {
        if (els.toast.parentElement === host) document.body.append(els.toast);
      },
      { once: true },
    );
  }
}

export function hideToast() {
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
