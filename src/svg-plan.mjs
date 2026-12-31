// @ts-check
/**
 * Read the plan's area labels and viewBox out of `src/map.svg`.
 *
 * The drawing is the source of truth: build.mjs calls this for the label
 * anchors and map dimensions, and the unit tests feed it small fixture SVGs so
 * transform nesting and label extraction are tested without a browser.
 *
 * @typedef {import('./geometry.mjs').Matrix} Matrix
 */
import { applyMatrix, identityMatrix, multiplyMatrices, parseTransform } from './geometry.mjs';

/**
 * @param {string} attrs
 * @param {string} name
 * @returns {string}
 */
function attrOf(attrs, name) {
  const m = new RegExp(`${name}\\s*=\\s*"([^"]*)"`).exec(attrs);
  return m ? m[1] : '';
}

/**
 * @param {string | undefined} value
 * @param {number} [fallback]
 * @returns {number}
 */
function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** @param {number} value @returns {number} */
const round4 = (value) => Number(value.toFixed(4));

/**
 * @param {string} source
 * @returns {{ w: number, h: number, areas: { name: string, x: number, y: number }[] }}
 */
export function readAreaLabels(source) {
  const viewBox = /viewBox="([^"]+)"/.exec(source);
  const box = viewBox
    ? viewBox[1]
        .trim()
        .split(/[\s,]+/)
        .map(Number)
    : [];
  const vx = Number.isFinite(box[0]) ? box[0] : 0;
  const vy = Number.isFinite(box[1]) ? box[1] : 0;
  const vw = box[2];
  const vh = box[3];
  if (!vw || !vh) throw new Error('map.svg needs a viewBox with a width and height');

  /* Each area name is a <g transform="translate … rotate …"> holding one or
     more <text> lines. The label's anchor is the mean of its line anchors,
     mapped through the group transform. Multi-line names (back slab) join with
     spaces; blank padding lines carry no ink and are ignored entirely. */
  const tag = /<(\/?)([a-zA-Z][\w:.-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
  /** @type {{ matrix: Matrix, lines: { x: number, y: number, text: string }[] }[]} */
  const stack = [];
  /** @type {{ name: string, x: number, y: number }[]} */
  const areas = [];
  for (let m = tag.exec(source); m; m = tag.exec(source)) {
    const closing = m[1] === '/';
    const name = m[2].toLowerCase();
    const attrs = m[3] || '';

    if (closing) {
      if (name !== 'g') continue;
      const group = stack.pop();
      const lines = group ? group.lines.filter((line) => line.text) : [];
      if (!lines.length) continue;
      const meanX = lines.reduce((sum, line) => sum + line.x, 0) / lines.length;
      const meanY = lines.reduce((sum, line) => sum + line.y, 0) / lines.length;
      const [x, y] = applyMatrix(group ? group.matrix : identityMatrix(), meanX, meanY);
      areas.push({
        name: lines.map((line) => line.text).join(' '),
        x: round4((x - vx) / vw),
        y: round4((y - vy) / vh),
      });
      continue;
    }

    if (name === 'g') {
      const parent = stack.length ? stack[stack.length - 1].matrix : identityMatrix();
      stack.push({ matrix: multiplyMatrices(parent, parseTransform(attrOf(attrs, 'transform'))), lines: [] });
    } else if (name === 'text') {
      const start = tag.lastIndex;
      const end = source.indexOf('</text>', start);
      if (end < 0) continue;
      const text = source
        .slice(start, end)
        .replace(/<[^>]+>/g, '')
        .trim();
      const host = stack[stack.length - 1];
      if (host) host.lines.push({ x: num(attrOf(attrs, 'x')), y: num(attrOf(attrs, 'y')), text });
      tag.lastIndex = end + '</text>'.length;
    }
  }

  areas.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return { w: vw, h: vh, areas };
}
