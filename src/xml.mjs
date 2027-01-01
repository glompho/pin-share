// @ts-check
/**
 * Escape one XML/HTML text or attribute value.
 *
 * Shared by the SVG writers (poster, QR) and the page build so every value is
 * escaped the same way.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function escapeXml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => {
    if (character === '&') return '&amp;';
    if (character === '<') return '&lt;';
    if (character === '>') return '&gt;';
    if (character === '"') return '&quot;';
    return '&apos;';
  });
}
