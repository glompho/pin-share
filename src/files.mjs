// @ts-check
/**
 * Pure shape helpers for the JSON file export/import. No DOM or storage here;
 * `collections-ui.mjs` performs the download, file read and store writes.
 *
 * @typedef {import('./types.js').Collection} Collection
 * @typedef {import('./types.js').Pin} Pin
 * @typedef {import('./types.js').Store} Store
 */

import { cleanPins, copyPins } from './board.mjs';
import { t } from './copy.mjs';
import { MAX_COLLECTIONS } from './store.mjs';

export const EXPORT_APP = 'pin-share';
export const EXPORT_VERSION = 2;

/**
 * Build the object written by "Export everything".
 *
 * @param {{
 *   store: Store,
 *   pins: Pin[],
 *   selected: number|null,
 *   labels: boolean,
 *   pinMode: 'pin'|'dot'|'tiny',
 * }} data
 * @returns {{
 *   app: string,
 *   version: number,
 *   collections: Collection[],
 *   current: string|null,
 *   board: Pin[],
 *   selected: number|null,
 *   prefs: { labels: boolean, pinMode: 'pin'|'dot'|'tiny' },
 * }}
 */
export function exportPayload({ store, pins, selected, labels, pinMode }) {
  return {
    app: EXPORT_APP,
    version: EXPORT_VERSION,
    collections: store.items,
    current: store.current,
    board: copyPins(pins),
    selected,
    prefs: { labels, pinMode },
  };
}

/**
 * Read an imported file's collections (current shape or legacy `sets`), board
 * and display preferences without touching the store or the DOM.
 *
 * @param {unknown} data
 * @returns {{
 *   incoming: unknown[],
 *   pins: Pin[],
 *   selected: number,
 *   prefs: { labels?: boolean, pinMode?: 'pin'|'dot'|'tiny' },
 * }}
 */
export function parseImportFile(data) {
  const record = data && typeof data === 'object' ? /** @type {Record<string, unknown>} */ (data) : {};
  const incoming = Array.isArray(record.collections)
    ? record.collections
    : Array.isArray(record.sets)
      ? record.sets
      : [];
  const pins = Array.isArray(record.board) ? cleanPins(record.board) : [];
  const selected =
    pins.length && typeof record.selected === 'number' && record.selected >= 0 && record.selected < pins.length
      ? record.selected
      : 0;

  /** @type {{ labels?: boolean, pinMode?: 'pin'|'dot'|'tiny' }} */
  const prefs = {};
  if (record.prefs && typeof record.prefs === 'object') {
    const rawPrefs = /** @type {Record<string, unknown>} */ (record.prefs);
    if (typeof rawPrefs.labels === 'boolean') prefs.labels = rawPrefs.labels;
    if (rawPrefs.pinMode === 'pin' || rawPrefs.pinMode === 'dot' || rawPrefs.pinMode === 'tiny') {
      prefs.pinMode = rawPrefs.pinMode;
    }
  }
  return { incoming, pins, selected, prefs };
}

/**
 * Build the status line shown after a merge/import.
 *
 * @param {{ added: number, copied: number, identical: number, skippedFull: number, skippedInvalid: number }} merged
 * @param {{ boardOpened?: boolean, boardNote?: string }} [options]
 * @returns {string}
 */
export function describeImport(merged, { boardOpened = false, boardNote = '' } = {}) {
  const parts = [];
  if (merged.added) {
    parts.push(t(merged.added === 1 ? 'files.importAddedOne' : 'files.importAddedMany', { count: merged.added }));
  }
  if (merged.copied) {
    parts.push(t(merged.copied === 1 ? 'files.importCopiedOne' : 'files.importCopiedMany', { count: merged.copied }));
  }
  if (boardOpened) parts.push(t('files.importOpened'));
  if (merged.identical) {
    parts.push(
      t(merged.identical === 1 ? 'files.importIdenticalOne' : 'files.importIdenticalMany', {
        count: merged.identical,
      }),
    );
  }
  if (merged.skippedFull) {
    parts.push(t('files.importSkippedFull', { count: merged.skippedFull, max: MAX_COLLECTIONS }));
  }
  if (merged.skippedInvalid) {
    parts.push(
      t(merged.skippedInvalid === 1 ? 'files.importSkippedInvalidOne' : 'files.importSkippedInvalidMany', {
        count: merged.skippedInvalid,
      }),
    );
  }
  let said = parts.join('; ');
  if (!said) {
    said = boardNote.trim() ? `${t('files.importNothingBoard')}${boardNote}` : t('files.importNothing');
  } else {
    said = `${said.charAt(0).toUpperCase()}${said.slice(1)}${boardNote}`;
  }
  return said;
}
