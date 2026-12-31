// @ts-check
/**
 * Pure shape helpers for the JSON file export/import. No DOM or storage here;
 * `collections-ui.mjs` performs the download, file read and store writes.
 *
 * @typedef {import('./types.js').Collection} Collection
 * @typedef {import('./types.js').Pin} Pin
 * @typedef {import('./types.js').Store} Store
 */

import { cleanPins } from './board.mjs';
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
 *   pinMode: 'pin'|'separate'|'dot'|'tiny',
 * }} data
 * @returns {{
 *   app: string,
 *   version: number,
 *   collections: Collection[],
 *   current: string|null,
 *   board: Pin[],
 *   selected: number|null,
 *   prefs: { labels: boolean, pinMode: 'pin'|'separate'|'dot'|'tiny' },
 * }}
 */
export function exportPayload({ store, pins, selected, labels, pinMode }) {
  return {
    app: EXPORT_APP,
    version: EXPORT_VERSION,
    collections: store.items,
    current: store.current,
    board: pins.map((pin) => ({ ...pin })),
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
 *   prefs: { labels?: boolean, pinMode?: 'pin'|'separate'|'dot'|'tiny' },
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

  /** @type {{ labels?: boolean, pinMode?: 'pin'|'separate'|'dot'|'tiny' }} */
  const prefs = {};
  if (record.prefs && typeof record.prefs === 'object') {
    const rawPrefs = /** @type {Record<string, unknown>} */ (record.prefs);
    if (typeof rawPrefs.labels === 'boolean') prefs.labels = rawPrefs.labels;
    if (
      rawPrefs.pinMode === 'pin' ||
      rawPrefs.pinMode === 'separate' ||
      rawPrefs.pinMode === 'dot' ||
      rawPrefs.pinMode === 'tiny'
    ) {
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
    parts.push(`Imported ${merged.added} ${merged.added === 1 ? 'collection' : 'collections'}`);
  }
  if (merged.copied) {
    parts.push(
      `${merged.copied} changed ${merged.copied === 1 ? 'version' : 'versions'} kept as ${merged.copied === 1 ? 'an imported copy' : 'imported copies'}`,
    );
  }
  if (boardOpened) parts.push('opened its collection');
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
  return said;
}
