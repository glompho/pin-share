// @ts-check
/**
 * Modal dialog opener tracking. Native <dialog> only returns focus to the
 * element that opened it if that element is still connected and visible; rows
 * and cards re-render, so keep an explicit opener plus a fallback finder.
 *
 * @typedef {() => Element | null} FocusFallback
 */

/** @type {WeakMap<HTMLDialogElement, { opener: Element | null, fallback: FocusFallback | null }>} */
const openers = new WeakMap();

/**
 * @param {Element | null | undefined} el
 * @returns {el is HTMLElement}
 */
export function focusWhenVisible(el) {
  if (!(el instanceof HTMLElement)) return false;
  if (!el.isConnected || el.getClientRects().length === 0 || el.closest('[hidden]')) return false;
  el.focus({ preventScroll: true });
  return true;
}

/**
 * @param {HTMLDialogElement} dialog
 * @param {FocusFallback | null} [fallback]
 */
export function rememberDialogOpener(dialog, fallback = null) {
  const active = document.activeElement;
  openers.set(dialog, { opener: active instanceof Element ? active : null, fallback });
}

/** @param {HTMLDialogElement} dialog */
export function restoreDialogFocus(dialog) {
  const saved = openers.get(dialog);
  openers.delete(dialog);
  if (!saved) return;
  if (focusWhenVisible(saved.opener)) return;
  if (saved.fallback) focusWhenVisible(saved.fallback());
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), a[href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Keep Tab and Shift+Tab cycling inside a modal dialog instead of stepping out
 * to browser chrome and back.
 * @param {HTMLElement} root
 * @param {KeyboardEvent} event
 */
export function trapDialogTab(root, event) {
  if (event.key !== 'Tab') return;
  const focusable = /** @type {HTMLElement[]} */ (
    [...root.querySelectorAll(FOCUSABLE_SELECTOR)].filter(
      (el) =>
        el instanceof HTMLElement &&
        el.getClientRects().length > 0 &&
        !el.closest('[hidden]') &&
        getComputedStyle(el).visibility !== 'hidden',
    )
  );
  if (!focusable.length) {
    event.preventDefault();
    return;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const active = document.activeElement;
  const activeInRoot = active instanceof Node && root.contains(active);
  if (event.shiftKey) {
    if (active === first || active === root || !activeInRoot) {
      event.preventDefault();
      last.focus({ preventScroll: true });
    }
  } else if (active === last || active === root || !activeInRoot) {
    event.preventDefault();
    first.focus({ preventScroll: true });
  }
}
