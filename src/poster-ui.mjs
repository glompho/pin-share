// @ts-check
/**
 * Browser glue for sharing a collection as a poster or map-only PNG/SVG:
 * snapshot the collection, build the pure SVG, rasterise when needed and hand
 * the file to the native share sheet or download it.
 */
import { copyPins } from './board.mjs';
import { t } from './copy.mjs';
import { els, state, world } from './core.mjs';
import { buildPoster, posterFileName } from './poster.mjs';

/**
 * @typedef {import('./types.js').Collection} Collection
 * @typedef {import('./types.js').Pin} Pin
 * @typedef {'png'|'svg'} PosterFormat
 * @typedef {{ poster: { svg: string, width: number, height: number }, input: { title: string } }} PosterBuild
 * @typedef {{ url: string, width: number, height: number, svgBytes: number, pngEstimateBytes: number }} PosterPreview
 */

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

/**
 * @param {number} count
 * @returns {string}
 */
function pinCountLabel(count) {
  return count === 1 ? t('common.pinCountOne') : t('common.pinCountMany', { count });
}

/**
 * @param {Collection} entry
 * @param {Pin[] | null} [pinsOverride]
 * @returns {{ title: string, meta: string, pins: Pin[], mapSvg: string }}
 */
function posterInput(entry, pinsOverride = null) {
  const current = entry.id === state.collectionId;
  const pins = copyPins(pinsOverride ?? (current ? state.pins : entry.pins));
  const map = document.querySelector('#plan svg');
  if (!map) throw new Error(t('poster.errorPlanNotReady'));
  const date = entry.createdAt
    ? new Date(entry.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
    : '';
  const meta = date ? t('poster.meta', { pins: pinCountLabel(pins.length), date }) : pinCountLabel(pins.length);
  return {
    title: entry.name,
    meta,
    pins,
    mapSvg: map.outerHTML,
  };
}

/**
 * @param {{ svg: string, width: number, height: number }} poster
 * @returns {Promise<Blob>}
 */
async function rasterisePoster({ svg, width, height }) {
  const source = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(source);
  try {
    const image = new Image();
    image.decoding = 'async';
    await new Promise((resolve, reject) => {
      image.onload = () => resolve(undefined);
      image.onerror = () => reject(new Error(t('poster.errorLoad')));
      image.src = url;
    });
    const scale = Math.min(2, 4096 / Math.max(width, height), Math.sqrt(16_000_000 / (width * height)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error(t('poster.errorCanvas'));
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error(t('poster.errorPng')));
      }, 'image/png');
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Share a file when the browser can share files; otherwise download it.
 *
 * @param {Blob} blob
 * @param {string} filename
 * @param {string} mime
 * @param {string} label
 * @param {string} text
 * @returns {Promise<string>}
 */
async function shareFileOrDownload(blob, filename, mime, label, text) {
  const file = new File([blob], filename, { type: mime });
  if (
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({ files: [file], title: t('meta.appTitle'), text });
      return t('poster.shared', { label });
    } catch (error) {
      if (error && /** @type {{ name?: string }} */ (error).name === 'AbortError') return '';
    }
  }
  downloadBlob(blob, filename);
  return t('poster.saved', { label });
}

/**
 * @param {Collection} entry
 * @param {boolean} withNotes
 * @param {string} link
 * @param {Pin[] | null} pins
 * @returns {PosterBuild}
 */
function posterFor(entry, withNotes, link = '', pins = null) {
  const input = posterInput(entry, pins);
  const poster = buildPoster({
    ...input,
    labels: state.labels,
    pinMode: state.pinMode,
    wallGrid: world.wallGrid,
    withNotes,
    link,
  });
  return { poster, input };
}

/**
 * Build a small SVG preview for the share card, plus an approximate PNG size
 * for comparison. The PNG estimate uses the rough ratio measured from this
 * line-art poster's PNG exports; the caller owns and revokes the URL.
 *
 * @param {Collection} entry
 * @param {{ withNotes?: boolean, link?: string, pins?: Pin[] | null }} [options]
 * @returns {PosterPreview}
 */
export function posterPreview(entry, { withNotes = true, link = '', pins = null } = {}) {
  const { poster } = posterFor(entry, withNotes, link, pins);
  const blob = new Blob([poster.svg], { type: 'image/svg+xml;charset=utf-8' });
  return {
    url: URL.createObjectURL(blob),
    width: poster.width,
    height: poster.height,
    svgBytes: blob.size,
    pngEstimateBytes: Math.round(blob.size * 7.3),
  };
}

/**
 * Put a ready-to-print A4 portrait poster in the hidden print sheet and open
 * the browser print dialog, where it can also be saved as a PDF.
 *
 * @param {Collection} entry
 * @param {{ withNotes?: boolean, link?: string, pins?: Pin[] | null }} [options]
 * @returns {void}
 */
export function printPoster(entry, { withNotes = true, link = '', pins = null } = {}) {
  const { poster } = posterFor(entry, withNotes, link, pins);
  els.printSheet.innerHTML = poster.svg;
  const previousTitle = document.title;
  document.title = t('poster.docTitle', { title: entry.name });
  try {
    window.print();
  } finally {
    document.title = previousTitle;
  }
}

/**
 * Build and share (or download) one collection's poster.
 *
 * @param {Collection} entry
 * @param {{ format?: PosterFormat, withNotes?: boolean, shareText?: string, link?: string, pins?: Pin[] | null }} [options]
 * @returns {Promise<string>} Status line for the share card, or '' if cancelled.
 */
export async function exportPoster(
  entry,
  { format = 'png', withNotes = true, shareText = '', link = '', pins = null } = {},
) {
  const { poster, input } = posterFor(entry, withNotes, link, pins);
  const label = format === 'svg' ? 'SVG' : 'PNG';
  const filename = posterFileName(input.title, format, withNotes);
  let blob;
  if (format === 'svg') {
    blob = new Blob([poster.svg], { type: 'image/svg+xml;charset=utf-8' });
  } else {
    if (document.fonts?.ready) await document.fonts.ready;
    blob = await rasterisePoster(poster);
  }
  return shareFileOrDownload(blob, filename, format === 'svg' ? 'image/svg+xml' : 'image/png', label, shareText);
}
