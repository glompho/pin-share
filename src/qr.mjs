// @ts-check
/**
 * Local QR code helpers for the share card and poster. Rendering uses the
 * bundled qrcode-generator package; no request or remote image is involved.
 *
 * @typedef {{ size: number, count: number, margin: number, path: string }} QrCode
 */

import qrcode from 'qrcode-generator';
import { t } from './copy.mjs';

const DEFAULT_MARGIN = 4;

/**
 * @param {string} value
 * @returns {string}
 */
function escapeAttr(value) {
  return String(value).replace(/[&<>"']/g, (character) => {
    if (character === '&') return '&amp;';
    if (character === '<') return '&lt;';
    if (character === '>') return '&gt;';
    if (character === '"') return '&quot;';
    return '&apos;';
  });
}

/**
 * Build the QR matrix path for a link. Error level M is used when the data
 * fits, falling back to L for longer links; returns null when it is too long.
 *
 * @param {string} text
 * @param {{ margin?: number }} [options]
 * @returns {QrCode|null}
 */
export function qrMatrix(text, { margin = DEFAULT_MARGIN } = {}) {
  const data = String(text || '');
  if (!data) return null;
  /** @type {Array<'M'|'L'>} */
  const levels = ['M', 'L'];
  for (const level of levels) {
    try {
      const qr = qrcode(0, level);
      qr.addData(data, 'Byte');
      qr.make();
      const count = qr.getModuleCount();
      const size = count + margin * 2;
      let path = '';
      for (let row = 0; row < count; row += 1) {
        let col = 0;
        while (col < count) {
          if (!qr.isDark(row, col)) {
            col += 1;
            continue;
          }
          const start = col;
          while (col < count && qr.isDark(row, col)) col += 1;
          const length = col - start;
          path += `M${start + margin} ${row + margin}h${length}v1h-${length}z`;
        }
      }
      return { size, count, margin, path };
    } catch {
      /* Try the lower error-correction level, or give up for an oversized link. */
    }
  }
  return null;
}

/**
 * Standalone QR SVG markup, or '' when the link is too long for a QR code.
 *
 * @param {string} text
 * @param {{ label?: string, margin?: number, dark?: string, light?: string }} [options]
 * @returns {string}
 */
export function qrSvg(
  text,
  { label = t('qr.labelFallback'), margin = DEFAULT_MARGIN, dark = '#141517', light = '#ffffff' } = {},
) {
  const qr = qrMatrix(text, { margin });
  if (!qr) return '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${qr.size} ${qr.size}" shape-rendering="crispEdges" role="img" aria-label="${escapeAttr(label)}"><rect width="${qr.size}" height="${qr.size}" fill="${light}"/><path d="${qr.path}" fill="${dark}"/></svg>`;
}
