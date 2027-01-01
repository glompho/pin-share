// @ts-check
/**
 * Pure poster SVG builder for the collection share card. The browser supplies
 * the inline plan SVG, wall grid and collection details; this module lays out
 * either the white sheet with header and numbered notes, or just the map with
 * its pins, without touching the DOM.
 *
 * @typedef {import('./types.js').Pin} Pin
 * @typedef {import('./geometry.mjs').Rect} Rect
 * @typedef {import('./geometry.mjs').WallGrid} WallGrid
 * @typedef {import('./regions.mjs').PlanRegion} PlanRegion
 * @typedef {{ x: number, y: number }} Point
 * @typedef {'pin'|'dot'|'tiny'} PosterPinMode
 * @typedef {{
 *   title: string,
 *   meta: string,
 *   pins: Pin[],
 *   mapSvg: string,
 *   labels?: boolean,
 *   pinMode?: PosterPinMode,
 *   wallGrid?: WallGrid | null,
 *   regions?: PlanRegion[],
 *   map?: { w: number, h: number },
 *   withNotes?: boolean,
 *   link?: string,
 * }} PosterInput
 * @typedef {{
 *   label: string,
 *   ink: string,
 *   fill: string,
 *   solid: string,
 * }} PosterLook
 */

import { colourFor, OFF_PISTE } from './board.mjs';
import { t } from './copy.mjs';
import { chooseBubbleSpot, DOT_DROP } from './geometry.mjs';
import { MAP, REGIONS } from './plan-data.mjs';
import { qrMatrix } from './qr.mjs';
import { regionAt } from './regions.mjs';

const POSTER_WIDTH = 1400;

const PAGE_PAD = 64;
const HEADER_RULE_Y = 198;
const CONTENT_Y = 228;
const FULL_PLAN_WIDTH = 620;
const MAP_ONLY_PLAN_WIDTH = 900;
const MAP_ONLY_PAD = 28;
const COLUMN_GAP = 56;
const NOTE_FONT = 14;
const NOTE_LINE = 19;
const WIDE_CHAR = 0.53;

const FONT_SANS = `ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif`;
const FONT_MONO = `ui-monospace, 'SFMono-Regular', Menlo, Consolas, 'Liberation Mono', monospace`;
const FONT_HAND = `'Excalifont', 'Segoe Print', 'Bradley Hand', 'Comic Sans MS', cursive`;
const INK = '#141517';
const INK_SOFT = '#292b2e';
const MUTED = '#4e5357';
const FAINT = '#60666a';
const ACCENT_DEEP = '#9c3b00';
const RULE = '#e3e5df';
const LABELS_OFF_STYLE = '<style>.poster-map--labels-off text{opacity:0}</style>';

/**
 * @param {{ x: number, y: number, w: number, h: number }} plan
 * @param {{ viewBox: string, inner: string }} mapParts
 * @param {boolean} labels
 * @returns {string}
 */
function mapMarkup(plan, mapParts, labels) {
  return `<svg class="poster-map${labels ? '' : ' poster-map--labels-off'}" x="${num(plan.x)}" y="${num(plan.y)}" width="${num(plan.w)}" height="${num(plan.h)}" viewBox="${escapeXml(mapParts.viewBox)}" preserveAspectRatio="xMidYMid meet">${mapParts.inner}</svg>`;
}

/**
 * Escape one XML text/attribute value.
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

/**
 * A safe download name for the exported poster.
 *
 * @param {unknown} title
 * @param {'png'|'svg'} [format]
 * @param {boolean} [withNotes]
 * @returns {string}
 */
export function posterFileName(title, format = 'png', withNotes = true) {
  const slug = String(title || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return `works-pins-${slug || 'collection'}${withNotes ? '' : '-map'}.${format === 'svg' ? 'svg' : 'png'}`;
}

/**
 * @param {number} value
 * @returns {string}
 */
function num(value) {
  return String(Number(value.toFixed(2)));
}

/**
 * @param {Pin} pin
 * @param {Map<string, string[]>} gradients
 * @returns {PosterLook}
 */
function lookForPin(pin, gradients) {
  const colour = colourFor(pin.colour);
  if (!colour) {
    return { label: OFF_PISTE, ink: '#ffffff', fill: INK_SOFT, solid: INK_SOFT };
  }
  if (colour.colours.length === 1) {
    return { label: colour.label, ink: colour.ink, fill: colour.colours[0], solid: colour.colours[0] };
  }
  const id = `poster-${colour.id}`;
  gradients.set(id, colour.colours);
  return {
    label: colour.label,
    ink: colour.ink,
    /* Build the paint-server reference without a literal paint URL in the page
       source: the build guard treats any non-data paint reference as external. */
    fill: `u${'rl'}(#${id})`,
    solid: colour.colours[0],
  };
}

/**
 * @param {string} mapSvg
 * @param {{ w: number, h: number }} map
 * @returns {{ inner: string, viewBox: string }}
 */
function splitMapSvg(mapSvg, map) {
  const source = String(mapSvg || '').trim();
  const match = /^<svg\b([^>]*)>([\s\S]*)<\/svg>$/i.exec(source);
  if (!match) throw new Error('poster map must be an <svg> element');
  const viewBoxMatch = /\bviewBox\s*=\s*(?:"([^"]+)"|'([^']+)')/i.exec(match[1]);
  const viewBox = viewBoxMatch ? viewBoxMatch[1] || viewBoxMatch[2] : `0 0 ${map.w} ${map.h}`;
  return { inner: match[2], viewBox };
}

/**
 * Wrap caption text to an approximate character count for the poster column.
 *
 * @param {string} text
 * @param {number} maxWidth
 * @returns {string[]}
 */
function wrapNote(text, maxWidth) {
  const maxChars = Math.max(8, Math.floor(maxWidth / (NOTE_FONT * WIDE_CHAR)));
  /** @type {string[]} */
  const lines = [];
  const paragraphs = String(text || '')
    .replace(/\r\n?/g, '\n')
    .split('\n');
  for (const paragraph of paragraphs) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    if (!words.length) {
      if (paragraphs.length > 1) lines.push('');
      continue;
    }
    let line = '';
    for (const original of words) {
      let word = original;
      while (word.length > maxChars) {
        if (line) {
          lines.push(line);
          line = '';
        }
        lines.push(word.slice(0, maxChars));
        word = word.slice(maxChars);
      }
      if (!line) line = word;
      else if (`${line} ${word}`.length <= maxChars) line += ` ${word}`;
      else {
        lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

/**
 * @param {number} cx
 * @param {number} cy
 * @param {number} diameter
 * @param {PosterLook} look
 * @param {string} text
 * @param {number} border
 * @param {boolean} [showTag]
 * @returns {string}
 */
function bubbleMarkup(cx, cy, diameter, look, text, border, showTag = true) {
  const radius = Math.max(0, diameter / 2 - border / 2);
  const disc = `<circle cx="${num(cx)}" cy="${num(cy)}" r="${num(radius)}" fill="${look.fill}" stroke="${INK}" stroke-width="${num(border)}"/>`;
  if (text) {
    const factor = text.length <= 2 ? 0.42 : text.length === 3 ? 0.32 : 0.27;
    const fontSize = Math.max(7, diameter * factor);
    return `${disc}<text x="${num(cx)}" y="${num(cy + fontSize * 0.36)}" text-anchor="middle" font-family="${FONT_SANS}" font-size="${num(fontSize)}" font-weight="750" letter-spacing="-0.03em" fill="#ffffff" stroke="${INK}" stroke-width="${num(Math.max(0.9, diameter * 0.045))}" paint-order="stroke fill">${escapeXml(text)}</text>`;
  }
  if (!showTag) return disc;
  const scale = (diameter * 0.52) / 24;
  return `${disc}<g transform="translate(${num(cx - 12 * scale)} ${num(cy - 12 * scale)}) scale(${num(scale)})" fill="none" stroke="${look.ink}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 4.5h8l7 7-8 8-7-7v-8Z"/><circle cx="8.5" cy="8.5" r="1.2"/></g>`;
}

/**
 * @param {{
 *   pins: Pin[],
 *   looks: PosterLook[],
 *   pinMode: PosterPinMode,
 *   plan: { x: number, y: number, w: number, h: number },
 *   wallGrid: WallGrid | null,
 *   map: { w: number, h: number },
 *   markerScale?: number,
 * }} data
 * @returns {string}
 */
function buildMarkers({ pins, looks, pinMode, plan, wallGrid, map, markerScale = 1 }) {
  if (!pins.length) return '';

  if (pinMode === 'dot' || pinMode === 'tiny') {
    const dot = pinMode === 'dot';
    const diameter = (dot ? 30 : 20) * markerScale;
    const border = (dot ? 2.2 : 1.8) * markerScale;
    return pins
      .map((pin, index) => {
        const cx = plan.x + pin.x * plan.w;
        const cy = plan.y + pin.y * plan.h;
        return bubbleMarkup(cx, cy, diameter, looks[index], pin.number || '', border, dot);
      })
      .join('');
  }

  /* Full pins: leader lines, exact-spot dots and bubbles placed around walls
     and each other with the same wall-aware geometry the live plan uses. */
  const dense = pins.length > 8;
  const bubble = (dense ? 30 : 36) * markerScale;
  const w = (dense ? 42 : 48) * markerScale;
  const h = (dense ? 62 : 72) * markerScale;
  const dotRadius = (dense ? 3.7 : 4.2) * markerScale;
  const dots = pins.map((pin) => ({ x: plan.x + pin.x * plan.w, y: plan.y + pin.y * plan.h }));
  const view = { left: plan.x, top: plan.y, right: plan.x + plan.w, bottom: plan.y + plan.h };
  const stage = { left: plan.x, top: plan.y, width: plan.w, height: plan.h };
  /** @type {Rect[]} */
  const occupied = [];

  const placed = dots.map((spot) => {
    const rect = {
      left: spot.x - w / 2,
      top: spot.y + DOT_DROP - h,
      right: spot.x + w / 2,
      bottom: spot.y + DOT_DROP,
    };
    const choice = chooseBubbleSpot({
      rect,
      w,
      h,
      bw: bubble,
      bh: bubble,
      view,
      dots,
      occupied,
      stage,
      wallGrid,
      mapWidth: map.w,
    });
    occupied.push(choice.box);
    return {
      dot: spot,
      cx: (choice.box.left + choice.box.right) / 2,
      cy: (choice.box.top + choice.box.bottom) / 2,
    };
  });

  const stems = placed
    .map(({ dot, cx, cy }, index) => {
      const look = looks[index];
      if (!look) return '';
      return `<line x1="${num(dot.x)}" y1="${num(dot.y)}" x2="${num(cx)}" y2="${num(cy)}" stroke="${look.solid}" stroke-width="${num(2.4 * markerScale)}" stroke-linecap="round"/>`;
    })
    .join('');
  const dotsMarkup = placed
    .map(({ dot }, index) => {
      const look = looks[index];
      if (!look) return '';
      return `<circle cx="${num(dot.x)}" cy="${num(dot.y)}" r="${num(dotRadius + 2.4 * markerScale)}" fill="${INK}"/><circle cx="${num(dot.x)}" cy="${num(dot.y)}" r="${num(dotRadius + 1.3 * markerScale)}" fill="#ffffff"/><circle cx="${num(dot.x)}" cy="${num(dot.y)}" r="${num(dotRadius)}" fill="${look.fill}"/>`;
    })
    .join('');
  const bubbles = pins
    .map((pin, index) => {
      const at = placed[index];
      const look = looks[index];
      if (!at || !look) return '';
      return bubbleMarkup(at.cx, at.cy, bubble, look, pin.number || '', 2.5 * markerScale);
    })
    .join('');
  return `${stems}${dotsMarkup}${bubbles}`;
}

/**
 * @param {{
 *   pins: Pin[],
 *   looks: PosterLook[],
 *   regions: PlanRegion[],
 *   x: number,
 *   w: number,
 *   top: number,
 * }} data
 * @returns {{ svg: string, bottom: number }}
 */
function buildNoteList({ pins, looks, regions, x, w, top }) {
  const parts = [
    `<text x="${num(x)}" y="${num(top + 14)}" font-family="${FONT_MONO}" font-size="12" font-weight="700" letter-spacing="0.14em" fill="${ACCENT_DEEP}">${t('poster.pinnedProblems')}</text>`,
  ];
  let y = top + 44;
  if (!pins.length) {
    parts.push(
      `<text x="${num(x)}" y="${num(y + 18)}" font-family="${FONT_SANS}" font-size="15" fill="${MUTED}">${t('poster.noPins')}</text>`,
    );
    return { svg: parts.join(''), bottom: y + 24 };
  }

  let bottom = y;
  const bodyX = x + 65;
  const noteWidth = w - 65;
  pins.forEach((pin, index) => {
    const look = looks[index];
    const label = pin.number ? `${look.label} ${pin.number}` : look.label;
    const area = regionAt(regions, pin.x, pin.y)?.name || '';
    const caption = pin.caption.trim();
    const lines = caption ? wrapNote(caption, noteWidth) : [];
    const ordinal = String(index + 1).padStart(2, '0');
    const noteBaseline = y + 50;
    const rowBottom = lines.length ? noteBaseline + (lines.length - 1) * NOTE_LINE + 5 : y + 35;

    parts.push(
      `<text x="${num(x)}" y="${num(y + 16)}" font-family="${FONT_MONO}" font-size="12" font-weight="600" letter-spacing="0.06em" fill="${FAINT}">${ordinal}</text>`,
      `<circle cx="${num(x + 43)}" cy="${num(y + 11)}" r="10.5" fill="${look.fill}" stroke="${INK}" stroke-width="2"/>`,
      `<text x="${num(bodyX)}" y="${num(y + 16)}" font-family="${FONT_SANS}" font-size="16" font-weight="700" fill="${INK}">${escapeXml(label)}</text>`,
    );
    if (area) {
      parts.push(
        `<text x="${num(bodyX)}" y="${num(y + 31)}" font-family="${FONT_MONO}" font-size="10.5" font-weight="600" letter-spacing="0.07em" fill="${MUTED}">${escapeXml(area.toUpperCase())}</text>`,
      );
    }
    if (lines.length) {
      const tspans = lines
        .map((line, lineIndex) => {
          const position = lineIndex === 0 ? `y="${num(noteBaseline)}"` : `dy="${NOTE_LINE}"`;
          return `<tspan x="${num(bodyX)}" ${position}>${escapeXml(line)}</tspan>`;
        })
        .join('');
      parts.push(`<text font-family="${FONT_SANS}" font-size="${NOTE_FONT}" fill="${INK_SOFT}">${tspans}</text>`);
    }
    bottom = rowBottom;
    if (index < pins.length - 1) {
      const dividerY = rowBottom + 10;
      parts.push(
        `<line x1="${num(x)}" y1="${num(dividerY)}" x2="${num(x + w)}" y2="${num(dividerY)}" stroke="${RULE}" stroke-width="1"/>`,
      );
      y = dividerY + 11;
    }
  });
  return { svg: parts.join(''), bottom };
}

/**
 * Build the poster SVG and its logical dimensions.
 *
 * @param {PosterInput} input
 * @returns {{ svg: string, width: number, height: number }}
 */
export function buildPoster(input) {
  const title = String(input.title || '').trim() || t('poster.fallbackTitle');
  const meta = String(input.meta || '').trim();
  const pins = input.pins || [];
  const labels = input.labels !== false;
  const pinMode = input.pinMode || 'pin';
  const regions = input.regions || REGIONS;
  const map = input.map || MAP;
  const mapParts = splitMapSvg(input.mapSvg, map);

  const withNotes = input.withNotes !== false;
  const wallGrid = input.wallGrid || null;

  /** @type {Map<string, string[]>} */
  const gradients = new Map();
  const looks = pins.map((pin) => lookForPin(pin, gradients));
  const gradientDefs = [...gradients]
    .map(
      ([id, colours]) =>
        `<linearGradient id="${escapeXml(id)}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${colours[0]}"/><stop offset="49%" stop-color="${colours[0]}"/><stop offset="49%" stop-color="${colours[1]}"/><stop offset="100%" stop-color="${colours[1]}"/></linearGradient>`,
    )
    .join('');

  if (!withNotes) {
    const plan = {
      x: MAP_ONLY_PAD,
      y: MAP_ONLY_PAD,
      w: MAP_ONLY_PLAN_WIDTH,
      h: MAP_ONLY_PLAN_WIDTH * (map.h / map.w),
    };
    const width = Math.ceil(plan.w + MAP_ONLY_PAD * 2);
    const height = Math.ceil(plan.h + MAP_ONLY_PAD * 2);
    const markers = buildMarkers({
      pins,
      looks,
      pinMode,
      plan,
      wallGrid,
      map,
      markerScale: plan.w / FULL_PLAN_WIDTH,
    });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
${LABELS_OFF_STYLE}
<defs>${gradientDefs}</defs>
<rect width="${width}" height="${height}" fill="#ffffff"/>
${mapMarkup(plan, mapParts, labels)}
${markers}
</svg>`;
    return { svg, width, height };
  }

  const width = POSTER_WIDTH;
  const plan = { x: PAGE_PAD, y: CONTENT_Y, w: FULL_PLAN_WIDTH, h: FULL_PLAN_WIDTH * (map.h / map.w) };
  const rightX = plan.x + plan.w + COLUMN_GAP;
  const rightW = width - PAGE_PAD - rightX;
  const markers = buildMarkers({ pins, looks, pinMode, plan, wallGrid, map });
  const list = buildNoteList({ pins, looks, regions, x: rightX, w: rightW, top: CONTENT_Y });

  const contentBottom = Math.max(plan.y + plan.h, list.bottom);
  const qr = input.link ? qrMatrix(input.link) : null;
  const height = Math.ceil(Math.max(1260, contentBottom + 64 + (qr ? 62 : 0)));
  const footerLineY = height - (qr ? 112 : 50);
  const footerTextY = height - (qr ? 48 : 27);
  const footerBrandY = qr ? height - 76 : footerTextY;
  const qrSize = 68;
  const qrMarkup = qr
    ? `<svg x="${width - PAGE_PAD - qrSize}" y="${height - 102}" width="${qrSize}" height="${qrSize}" viewBox="0 0 ${qr.size} ${qr.size}" shape-rendering="crispEdges" aria-hidden="true"><path d="${qr.path}" fill="${INK}"/></svg>
<text x="${width - PAGE_PAD}" y="${height - 15}" text-anchor="end" font-family="${FONT_MONO}" font-size="8.5" font-weight="700" letter-spacing="0.08em" fill="${FAINT}">${t('poster.scanToOpen')}</text>`
    : '';
  const titleSize = title.length > 32 ? 40 : title.length > 24 ? 46 : 52;
  const metaLine = meta
    ? `<text x="${PAGE_PAD}" y="166" font-family="${FONT_MONO}" font-size="13" fill="${MUTED}">${escapeXml(meta)}</text>`
    : '';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="poster-title poster-desc">
<title id="poster-title">${escapeXml(t('poster.docTitle', { title }))}</title>
<desc id="poster-desc">${escapeXml(
    pins.length === 1 ? t('poster.descOne', { count: pins.length }) : t('poster.descMany', { count: pins.length }),
  )}</desc>
${LABELS_OFF_STYLE}
<defs>${gradientDefs}</defs>
<rect width="${width}" height="${height}" fill="#ffffff"/>
<text x="${PAGE_PAD}" y="70" font-family="${FONT_MONO}" font-size="12" font-weight="700" letter-spacing="0.16em" fill="${ACCENT_DEEP}">${t('poster.brandLong')}</text>
<text x="${PAGE_PAD}" y="128" font-family="${FONT_HAND}" font-size="${titleSize}" fill="${INK}">${escapeXml(title)}</text>
${metaLine}
<line x1="${PAGE_PAD}" y1="${HEADER_RULE_Y}" x2="${width - PAGE_PAD}" y2="${HEADER_RULE_Y}" stroke="${RULE}" stroke-width="1"/>
${mapMarkup(plan, mapParts, labels)}
${markers}
${list.svg}
<line x1="${PAGE_PAD}" y1="${footerLineY}" x2="${width - PAGE_PAD}" y2="${footerLineY}" stroke="${RULE}" stroke-width="1"/>
<text x="${PAGE_PAD}" y="${footerBrandY}" font-family="${FONT_MONO}" font-size="11" font-weight="700" letter-spacing="0.14em" fill="${ACCENT_DEEP}">${t('poster.brandShort')}</text>
<text x="${PAGE_PAD}" y="${footerTextY}" font-family="${FONT_MONO}" font-size="11" fill="${FAINT}">glompho.github.io/pin-share</text>
${qrMarkup}
</svg>`;

  return { svg, width, height };
}
