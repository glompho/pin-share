// @ts-check
/**
 * The board's pure logic: circuit catalogue, note parsing, and the link codec.
 *
 * No DOM, no storage, no globals. `build.mjs` inlines this file into the page
 * with the `export` keywords stripped, and `test/board.test.mjs` imports it
 * directly — so the page and the tests run exactly the same code.
 *
 * @typedef {import('./types.js').Pin} Pin
 * @typedef {import('./types.js').Colour} Colour
 */

export const SCALE = 10000; // pin coords are stored as 0–10000 integers
export const MAX_PINS = 40;
export const MAX_NOTE = 140;
export const MAX_HASH = 4000;

/* No circuit: a problem that is not on one of the colour-coded sets. */
export const OFF_PISTE = 'Off-piste';

/* The colour-coded circuits at The Climbing Works, in the order they appear in
   the picker. The id is what travels in the URL. */
/** @type {Colour[]} */
export const COLOURS = [
  { id: 'blue', label: 'Blue', colours: ['#2f6fa8'], ink: '#ffffff' },
  { id: 'green', label: 'Green', colours: ['#2f7a5c'], ink: '#ffffff' },
  { id: 'purple', label: 'Purple', colours: ['#7a4fa3'], ink: '#ffffff' },
  { id: 'red', label: 'Red', colours: ['#c0392b'], ink: '#ffffff' },
  { id: 'irn-bru', label: 'Irn Bru', colours: ['#e2661f', '#2f6f9e'], ink: '#ffffff' },
  { id: 'mint', label: 'Mint', colours: ['#57b79a'], ink: '#1d1a15' },
  { id: 'wasp', label: 'Wasp', colours: ['#e8b62a', '#26221d'], ink: '#ffffff' },
  { id: 'murple', label: 'Murple', colours: ['#7a4fa3', '#57b79a'], ink: '#1d1a15' },
  { id: 'yellow', label: 'Yellow', colours: ['#d9a520'], ink: '#1d1a15' },
];

/**
 * @param {unknown} id
 * @returns {Colour|null}
 */
export function colourFor(id) {
  return COLOURS.find((colour) => colour.id === id) || null;
}

/* If the note names a circuit, we can pick the colour for them. */
/** @param {unknown} text @returns {string} */
const normalise = (text) =>
  String(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** @type {Map<string, string>} */
const COLOUR_WORDS = new Map(COLOURS.map((colour) => [normalise(colour.label), colour.id]));
COLOUR_WORDS.set('irnbru', 'irn-bru');

/**
 * @param {unknown} text
 * @returns {string|null}
 */
export function detectColour(text) {
  const tokens = normalise(text).split(' ').filter(Boolean);
  for (let i = 0; i < tokens.length; i += 1) {
    const pair = `${tokens[i]} ${tokens[i + 1]}`;
    if (COLOUR_WORDS.has(pair)) return COLOUR_WORDS.get(pair) ?? null;
    if (COLOUR_WORDS.has(tokens[i])) return COLOUR_WORDS.get(tokens[i]) ?? null;
  }
  return null;
}

/* The first number in the note becomes the problem number. */
/**
 * @param {unknown} text
 * @returns {string}
 */
export function detectNumber(text) {
  const match = String(text).match(/\d+/);
  return match ? match[0].slice(0, 4) : '';
}

/**
 * @param {unknown} value
 * @returns {string}
 */
export function cleanNumber(value) {
  return String(value).replace(/\D+/g, '').slice(0, 4);
}

/* The next pin in a numbered circuit: 24 → 25, 009 → 010. */
/**
 * @param {unknown} value
 * @returns {string}
 */
export function nextNumber(value) {
  const digits = cleanNumber(value);
  if (!digits) return '';
  const next = Math.min(Number(digits) + 1, 9999);
  return String(next).padStart(digits.length, '0').slice(0, 4);
}

/* ------------------------------------------------------------ the link codec --- */

/** @param {number} value @returns {number} */
const clamp01 = (value) => Math.min(1, Math.max(0, value));

/**
 * @param {unknown} value
 * @returns {string}
 */
export function encodeField(value) {
  return encodeURIComponent(String(value)).replace(/%20/g, '+');
}

/**
 * @param {unknown} value
 * @returns {string}
 */
export function decodeField(value) {
  try {
    return decodeURIComponent(String(value).replace(/\+/g, '%20'));
  } catch {
    return '';
  }
}

/* The board codec: #pins=x,y,colour,number,note;x,y,…;… */
const INTEGER = /^-?\d+$/;

/**
 * @param {unknown} hash
 * @returns {Pin[]}
 */
export function readBoard(hash) {
  const raw = String(hash || '').replace(/^#/, '');
  const match = /(?:^|&)pins=([^&]*)/.exec(raw);
  if (!match) return [];

  /** @type {Pin[]} */
  const pins = [];
  for (const tuple of match[1].split(';')) {
    if (!tuple) continue;
    const fields = tuple.split(',');
    if (fields.length < 2) continue;
    /* Number('') and Number('0x10') both produce a number, but neither is a
       coordinate the link format describes. Reject them before clamping. */
    if (!INTEGER.test(fields[0]) || !INTEGER.test(fields[1])) continue;
    const x = Number(fields[0]);
    const y = Number(fields[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const colour = colourFor(fields[2] || '');
    pins.push({
      x: clamp01(x / SCALE),
      y: clamp01(y / SCALE),
      colour: colour ? colour.id : null,
      number: cleanNumber(fields[3] || ''),
      caption: decodeField(fields[4] || '')
        .trim()
        .slice(0, MAX_NOTE),
    });
    if (pins.length >= MAX_PINS) break;
  }
  return pins;
}

/* The optional &sel=N names the selected pin (0-based); the first pin is
   implicit, which keeps every existing link working. */
/**
 * @param {unknown} hash
 * @param {number} count
 * @returns {number|null}
 */
export function readSelected(hash, count) {
  if (!count) return null;
  const match = /(?:^|&)sel=(\d+)/.exec(String(hash || '').replace(/^#/, ''));
  if (!match) return 0;
  const index = Number(match[1]);
  return index >= 0 && index < count ? index : 0;
}

/**
 * @param {Pin[]} pins
 * @param {number|null} [selected]
 * @returns {string}
 */
export function boardHash(pins, selected) {
  const payload = pins
    .map((pin) =>
      [
        Math.round(pin.x * SCALE),
        Math.round(pin.y * SCALE),
        pin.colour || '',
        pin.number || '',
        pin.caption ? encodeField(pin.caption) : '',
      ].join(','),
    )
    .join(';');
  const pick =
    typeof selected === 'number' && Number.isInteger(selected) && selected > 0 && selected < pins.length
      ? `&sel=${selected}`
      : '';
  return `#pins=${payload}${pick}`;
}

/**
 * @param {unknown} url
 * @returns {boolean}
 */
export function linkIsLong(url) {
  return String(url).length > MAX_HASH;
}

/* Saved sets are stored as plain objects; keep only the valid ones. */
/**
 * @param {unknown} value
 * @returns {Pin[]}
 */
export function cleanPins(value) {
  if (!Array.isArray(value)) return [];
  /** @type {Pin[]} */
  const pins = [];
  for (const raw of value.slice(0, MAX_PINS)) {
    if (!raw || typeof raw !== 'object') continue;
    const candidate =
      /** @type {{ x?: unknown, y?: unknown, colour?: unknown, number?: unknown, caption?: unknown }} */ (raw);
    const x = Number(candidate.x);
    const y = Number(candidate.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const colour = colourFor(candidate.colour || '');
    pins.push({
      x: clamp01(x),
      y: clamp01(y),
      colour: colour ? colour.id : null,
      number: cleanNumber(candidate.number || ''),
      caption: String(candidate.caption || '').slice(0, MAX_NOTE),
    });
  }
  return pins;
}
