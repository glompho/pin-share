import { t } from './copy.mjs';
import { els } from './core.mjs';
import { MAX_COLLECTIONS } from './store.mjs';
/**
 * Toasts, clipboard copy and the saved-state warning. Depends only on DOM/state.
 *
 * @typedef {{ label: string, run: () => void }} ToastAction
 * @typedef {{
 *   timer: number,
 *   deadline: number,
 *   remaining: number,
 *   paused: boolean,
 *   expire: () => void,
 * }} ToastClock
 * @typedef {{ el: HTMLElement, clock: ToastClock }} OlderToast
 */

/** @type {ToastAction | null} */
export let toastUndo = null;

let liveParity = false;

/**
 * Announce a short message politely through the always-present live region,
 * including picking prompts and notices that are not toasts.
 * @param {string} message
 */
export function announce(message) {
  liveParity = !liveParity;
  els.liveStatus.textContent = liveParity ? message : `${message}\u200b`;
}

const MAX_TOASTS = 3;
const UNDO_MS = 6000;
const NOTICE_MS = 2800;

/** @type {OlderToast[]} */
const olderToasts = [];

/** @type {{ x: number, y: number } | null} */
let hoverPoint = null;

/**
 * @param {() => void} expire
 * @returns {ToastClock}
 */
function makeClock(expire) {
  return { timer: 0, deadline: 0, remaining: 0, paused: false, expire };
}

/** @param {ToastClock} clock */
function clearClock(clock) {
  clearTimeout(clock.timer);
  clock.timer = 0;
  clock.deadline = 0;
  clock.remaining = 0;
  clock.paused = false;
}

/**
 * @param {ToastClock} clock
 * @param {number} ms
 */
function startClock(clock, ms) {
  clearTimeout(clock.timer);
  clock.paused = false;
  clock.remaining = ms;
  clock.deadline = Date.now() + ms;
  clock.timer = setTimeout(clock.expire, ms);
}

/** @param {ToastClock} clock */
function pauseClock(clock) {
  if (clock.paused) return;
  clearTimeout(clock.timer);
  clock.timer = 0;
  clock.remaining = Math.max(0, clock.deadline - Date.now());
  clock.paused = true;
}

/** @param {ToastClock} clock */
function resumeClock(clock) {
  if (!clock.paused) return;
  clock.paused = false;
  if (clock.remaining <= 0) {
    clock.timer = 0;
    clock.expire();
    return;
  }
  clock.deadline = Date.now() + clock.remaining;
  clock.timer = setTimeout(clock.expire, clock.remaining);
}

/** @param {HTMLElement} el @returns {boolean} */
function pointerOverToast(el) {
  if (!hoverPoint) return false;
  const rect = el.getBoundingClientRect();
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    hoverPoint.x >= rect.left &&
    hoverPoint.x <= rect.right &&
    hoverPoint.y >= rect.top &&
    hoverPoint.y <= rect.bottom
  );
}

/**
 * @param {ToastClock} clock
 * @param {HTMLElement} el
 */
function syncClockPause(clock, el) {
  if (pointerOverToast(el) || el.contains(document.activeElement)) pauseClock(clock);
  else resumeClock(clock);
}

/* Toasts pass pointer events through to the plan, so hover is read from the
   pointer position against their rectangles instead of a hover event. */
function syncToastPauseStates() {
  if (els.toast.classList.contains('is-on')) syncClockPause(activeClock, els.toast);
  for (const entry of olderToasts) syncClockPause(entry.clock, entry.el);
}

function onToastFocusChange() {
  queueMicrotask(syncToastPauseStates);
}

/** @param {PointerEvent} event */
function onToastPointerMove(event) {
  if (event.pointerType === 'touch') return;
  hoverPoint = { x: event.clientX, y: event.clientY };
  syncToastPauseStates();
}

function clearHoverPoint() {
  if (!hoverPoint) return;
  hoverPoint = null;
  syncToastPauseStates();
}

/** @type {ToastClock} */
const activeClock = makeClock(() => hideToast());

/* Pause a toast's countdown while the pointer rests over it or keyboard focus
   is inside it, and pick the countdown up again once both leave. */
els.toast.addEventListener('focusin', onToastFocusChange);
els.toast.addEventListener('focusout', onToastFocusChange);
window.addEventListener('pointermove', onToastPointerMove, { passive: true });
document.addEventListener('pointerleave', clearHoverPoint);
window.addEventListener('blur', clearHoverPoint);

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
  clearClock(entry.clock);
  const index = olderToasts.indexOf(entry);
  if (index !== -1) olderToasts.splice(index, 1);
  entry.el.remove();
}

/* A new toast takes the main slot, but a toast that is still on screen moves
   into the short stack beneath it rather than disappearing. Its Undo stays
   clickable until its own time runs out. */
function demoteActiveToast() {
  if (!els.toast.classList.contains('is-on')) return;
  const remaining = activeClock.paused ? activeClock.remaining : activeClock.deadline - Date.now();
  if (remaining <= 0) return;
  const text = els.toastText.textContent || '';
  const undo = toastUndo;
  const focusedAction = document.activeElement === els.toastAction;
  const el = document.createElement('div');
  el.className = 'toast toast--older is-on';
  const textEl = document.createElement('span');
  textEl.className = 'toast__text';
  textEl.textContent = text;
  el.append(textEl);
  /** @type {HTMLButtonElement | null} */
  let actionButton = null;
  if (undo) {
    actionButton = document.createElement('button');
    actionButton.type = 'button';
    actionButton.className = 'toast__action';
    actionButton.textContent = undo.label;
    el.append(actionButton);
  }
  /** @type {ToastClock} */
  const clock = makeClock(() => {});
  /** @type {OlderToast} */
  const entry = { el, clock };
  clock.expire = () => removeOlderToast(entry);
  if (actionButton && undo) {
    actionButton.addEventListener('click', () => {
      removeOlderToast(entry);
      undo.run();
    });
  }
  el.addEventListener('focusin', onToastFocusChange);
  el.addEventListener('focusout', onToastFocusChange);
  els.toast.after(el);
  olderToasts.unshift(entry);
  while (olderToasts.length > MAX_TOASTS - 1) {
    const oldest = olderToasts.pop();
    if (oldest) removeOlderToast(oldest);
  }
  startClock(clock, remaining);
  /* Move focus to the matching action in the stacked copy before the main slot
     is rewritten for the next toast. */
  if (focusedAction && actionButton) actionButton.focus({ preventScroll: true });
}

export function hideToast() {
  clearClock(activeClock);
  els.toast.classList.remove('is-on');
  els.toastAction.hidden = true;
  els.toastAction.textContent = '';
  toastUndo = null;
}

/**
 * @param {string} message
 * @param {ToastAction | null} [undo]
 * @param {{ saveSuffix?: boolean }} [options]
 */
export function toast(message, undo = null, { saveSuffix = true } = {}) {
  placeToast();
  demoteActiveToast();
  /* A failed save must not disappear under the next cheerful message. */
  const suffix = saveProblem && saveSuffix ? t('save.notSavedSuffix') : '';
  const text = `${message}${suffix}`;
  els.toastText.textContent = text;
  announce(text);
  toastUndo = undo;
  els.toastAction.hidden = !undo;
  els.toastAction.textContent = undo ? undo.label : '';
  els.toast.classList.add('is-on');
  const duration = undo ? UNDO_MS : NOTICE_MS;
  startClock(activeClock, duration);
  syncToastPauseStates();
}

/* Saving can fail because the browser refused the write (quota, private mode)
   or because the collection list is full and a board arrived from a link. Say
   so on the Saved button and in its sheet, and toast once per new problem. */
export let saveProblem = '';

/** @type {Record<string, string>} */
const SAVE_PROBLEM_WARNING = {
  full: 'save.warningFull',
  write: 'save.warningWrite',
  removed: 'save.warningRemoved',
};

/** @type {Record<string, string>} */
const SAVE_PROBLEM_TOAST = {
  full: 'save.toastFull',
  write: 'save.toastWrite',
  removed: 'save.toastRemoved',
};

/** @param {string | null | undefined} kind */
export function setSaveProblem(kind) {
  const next = kind || '';
  const changed = Boolean(next) && saveProblem !== next;
  saveProblem = next;
  const full = next === 'full';
  const write = next === 'write';
  els.collectionsWarningText.textContent = next ? t(SAVE_PROBLEM_WARNING[next], { max: MAX_COLLECTIONS }) : '';
  els.collectionsWarning.hidden = !next;
  const offerExport = full || write;
  els.collectionsWarningActions.hidden = !offerExport;
  els.warningExportBtn.hidden = !offerExport;
  els.warningDeleteBtn.hidden = !full;
  els.savedBtn.classList.toggle('has-warning', Boolean(next));
  const label = next ? t('tool.savedProblemAria') : t('tool.savedAria');
  els.savedBtn.setAttribute('aria-label', label);
  els.savedBtn.title = label;
  if (!changed) return;
  toast(t(SAVE_PROBLEM_TOAST[next] || SAVE_PROBLEM_TOAST.removed), null, { saveSuffix: false });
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

/**
 * @param {Blob} blob
 * @param {string} filename
 * @returns {void}
 */
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
