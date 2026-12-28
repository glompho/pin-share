// @ts-check
/**
 * Browser glue for exporting the current collection as a poster: gather the
 * live plan, build the pure SVG, rasterise it for PNG and use the native file
 * share sheet where the browser offers one.
 */
import { flashCollectionsStatus, shareTextFor } from './collections-ui.mjs';
import { els, state, world } from './core.mjs';
import { boardTitle, currentCollection } from './persistence.mjs';
import { buildPoster, posterFileName } from './poster.mjs';

let busy = false;

/**
 * @param {boolean} on
 * @returns {void}
 */
function setBusy(on) {
  busy = on;
  els.saveImageBtn.disabled = on;
  els.saveSvgBtn.disabled = on;
}

/**
 * @param {Blob} blob
 * @param {string} filename
 * @returns {void}
 */
function downloadBlob(blob, filename) {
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
  return `${count} ${count === 1 ? 'pin' : 'pins'}`;
}

/**
 * @returns {{ title: string, meta: string, pins: import('./types.js').Pin[], mapSvg: string }}
 */
function posterInput() {
  const entry = currentCollection();
  const pins = state.pins.map((pin) => ({ ...pin }));
  const map = document.querySelector('#plan svg');
  if (!map) throw new Error('The plan is not ready');
  const date = entry?.createdAt
    ? new Date(entry.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
    : '';
  const meta = date ? `${pinCountLabel(pins.length)} · Made ${date}` : pinCountLabel(pins.length);
  return {
    title: boardTitle(),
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
      image.onerror = () => reject(new Error('Could not load the poster'));
      image.src = url;
    });
    const scale = Math.min(2, 4096 / Math.max(width, height), Math.sqrt(16_000_000 / (width * height)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas is not available');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Could not make the PNG'));
      }, 'image/png');
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Share a PNG file when the browser can share files; otherwise download it.
 *
 * @param {Blob} blob
 * @param {string} filename
 * @param {string} title
 * @param {string} text
 * @returns {Promise<string>}
 */
async function sharePngOrDownload(blob, filename, title, text) {
  const file = new File([blob], filename, { type: 'image/png' });
  if (
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({ files: [file], title, text });
      return 'Shared image.';
    } catch (error) {
      if (error && /** @type {{ name?: string }} */ (error).name === 'AbortError') return '';
    }
  }
  downloadBlob(blob, filename);
  return 'Saved image.';
}

/**
 * Save or share the current board as a white plan poster.
 *
 * @param {'png'|'svg'} [format]
 * @returns {Promise<void>}
 */
export async function saveBoardImage(format = 'png') {
  if (busy) return;
  setBusy(true);
  try {
    const input = posterInput();
    const poster = buildPoster({
      ...input,
      labels: state.labels,
      pinMode: state.pinMode,
      wallGrid: world.wallGrid,
    });
    if (format === 'svg') {
      const filename = posterFileName(input.title, 'svg');
      downloadBlob(new Blob([poster.svg], { type: 'image/svg+xml;charset=utf-8' }), filename);
      flashCollectionsStatus('Saved SVG.');
      return;
    }
    if (document.fonts?.ready) await document.fonts.ready;
    const png = await rasterisePoster(poster);
    const status = await sharePngOrDownload(
      png,
      posterFileName(input.title, 'png'),
      'Works Pins',
      shareTextFor(input.pins),
    );
    if (status) flashCollectionsStatus(status);
  } catch {
    flashCollectionsStatus('Couldn’t make the image — try again.');
  } finally {
    setBusy(false);
  }
}
