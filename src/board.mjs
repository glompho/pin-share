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
import { t } from './copy.mjs';

export const SCALE = 10000; // pin coords are stored as 0–10000 integers
export const MAX_PINS = 40;
export const MAX_NOTE = 140;
export const MAX_PERSONAL_NOTE = 1000;
export const MAX_HASH = 4000;

const NUMBER_DIGITS = 4;
const MAX_NUMBER = 10 ** NUMBER_DIGITS - 1;

/* No circuit: a problem that is not on one of the colour-coded sets. */
export const OFF_PISTE = t('circuit.offPiste');
/* Off-piste gets its own link section just like a circuit. */
export const OFF_PISTE_CODE = 'o';

/* The colour-coded circuits at The Climbing Works, in the order they appear in
   the picker. The id is what saved files carry; `code` is the one-letter heading
   for the circuit's section in a shared link. */
/** @type {Colour[]} */
export const COLOURS = [
  { id: 'blue', code: 'b', label: t('circuit.blue'), colours: ['#2f6fa8'], ink: '#ffffff' },
  { id: 'green', code: 'g', label: t('circuit.green'), colours: ['#2f7a5c'], ink: '#ffffff' },
  { id: 'purple', code: 'p', label: t('circuit.purple'), colours: ['#7a4fa3'], ink: '#ffffff' },
  { id: 'red', code: 'r', label: t('circuit.red'), colours: ['#c0392b'], ink: '#ffffff' },
  { id: 'irn-bru', code: 'i', label: t('circuit.irnBru'), colours: ['#e2661f', '#2f6f9e'], ink: '#ffffff' },
  { id: 'mint', code: 'm', label: t('circuit.mint'), colours: ['#57b79a'], ink: '#1d1a15' },
  { id: 'wasp', code: 'w', label: t('circuit.wasp'), colours: ['#e8b62a', '#26221d'], ink: '#ffffff' },
  { id: 'murple', code: 'u', label: t('circuit.murple'), colours: ['#7a4fa3', '#57b79a'], ink: '#1d1a15' },
  { id: 'yellow', code: 'y', label: t('circuit.yellow'), colours: ['#d9a520'], ink: '#1d1a15' },
];

/**
 * @param {unknown} id
 * @returns {Colour|null}
 */
export function colourFor(id) {
  return COLOURS.find((colour) => colour.id === id) || null;
}

/**
 * Shallow-copy a pin list so callers can edit independently.
 * @param {Pin[]} pins
 * @returns {Pin[]}
 */
export const copyPins = (pins) => pins.map((pin) => ({ ...pin }));

/**
 * Compare pin lists by the shared link identity, ignoring local-only fields
 * (done ticks and personal notes).
 * @param {Pin[]} a
 * @param {Pin[]} b
 * @returns {boolean}
 */
export const samePinList = (a, b) => a.length === b.length && boardHash(a, 0) === boardHash(b, 0);

/** @typedef {'plan'|'circuit'|'recent'} ProblemSort */

/** @type {ReadonlyMap<string, number>} */
const CIRCUIT_RANK = new Map(COLOURS.map((colour, index) => [colour.id, index]));

/**
 * @param {string|null} colour
 * @returns {number}
 */
function circuitRank(colour) {
  return colour ? (CIRCUIT_RANK.get(colour) ?? COLOURS.length) : COLOURS.length;
}

/**
 * Compare two problem-list rows for the circuit-then-number sort.
 * Circuits follow COLOURS order, Off-piste sits last, numbered pins come
 * before unnumbered ones, and ties keep plan order.
 *
 * @param {{ pin: Pin, index: number }} a
 * @param {{ pin: Pin, index: number }} b
 * @returns {number}
 */
function compareProblemRows(a, b) {
  const rankA = circuitRank(a.pin.colour);
  const rankB = circuitRank(b.pin.colour);
  if (rankA !== rankB) return rankA - rankB;
  const numberA = a.pin.number ? Number(a.pin.number) : null;
  const numberB = b.pin.number ? Number(b.pin.number) : null;
  if (numberA === null && numberB !== null) return 1;
  if (numberA !== null && numberB === null) return -1;
  if (numberA !== null && numberB !== null && numberA !== numberB) return numberA - numberB;
  return a.index - b.index;
}

/**
 * Rows of the problems list in display order, keeping each pin's original
 * index so selection and done toggles still address `state.pins`.
 *
 * @param {Pin[]} pins
 * @param {{ circuit?: string|null, hideDone?: boolean, sort?: ProblemSort }} [options]
 * @returns {{ pin: Pin, index: number }[]}
 */
export function problemOrder(pins, options = {}) {
  const { circuit = null, hideDone = false, sort = 'plan' } = options;
  /** @type {{ pin: Pin, index: number }[]} */
  const rows = [];
  pins.forEach((pin, index) => {
    if (circuit && (pin.colour || 'off-piste') !== circuit) return;
    if (hideDone && pin.done) return;
    rows.push({ pin, index });
  });
  if (sort === 'recent') rows.reverse();
  else if (sort === 'circuit') rows.sort(compareProblemRows);
  return rows;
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
    const pair = COLOUR_WORDS.get(`${tokens[i]} ${tokens[i + 1]}`);
    if (pair !== undefined) return pair;
    const single = COLOUR_WORDS.get(tokens[i]);
    if (single !== undefined) return single;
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
  return match ? match[0].slice(0, NUMBER_DIGITS) : '';
}

/**
 * @param {unknown} value
 * @returns {string}
 */
export function cleanNumber(value) {
  return String(value).replace(/\D+/g, '').slice(0, NUMBER_DIGITS);
}

/* The next pin in a numbered circuit: 24 → 25, 009 → 010. */
/**
 * @param {unknown} value
 * @returns {string}
 */
export function nextNumber(value) {
  const digits = cleanNumber(value);
  if (!digits) return '';
  const next = Math.min(Number(digits) + 1, MAX_NUMBER);
  return String(next).padStart(digits.length, '0').slice(0, NUMBER_DIGITS);
}

/**
 * Suggested number for a new pin in a circuit, from the collection's pins.
 * A brand-new named circuit starts at 1; a circuit with unnumbered pins, or
 * whose last pin was left unnumbered, stays blank. Off-piste never starts at
 * 1, but once it has a numbered last pin it keeps counting from that.
 *
 * @param {{ colour: string|null, number: string }[]} pins
 * @param {string|null} colour
 * @returns {string}
 */
export function suggestedPinNumber(pins, colour) {
  const last = pins[pins.length - 1];
  if (!colour) return last && last.colour === null && last.number ? nextNumber(last.number) : '';
  if (!pins.some((pin) => pin.colour === colour)) return '1';
  if (last && last.colour === colour && last.number) return nextNumber(last.number);
  return '';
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

/* The board codec: one section per circuit, e.g.
   #u=3xl,3o2,o,Nice+crimp&g=2ln,4xw,,The+good+crimp&sel=1
   Sections are keyed by a circuit's one-letter code; inside a section each pin
   is x,y,number,note with coordinates and numbers in base36 (a leading-zero
   number keeps its digits behind a `~`). Off-piste has its own `o` section. */
const INTEGER = /^-?\d+$/;
const BASE36 = /^[0-9a-z]+$/i;
const COLOUR_BY_CODE = new Map(COLOURS.map((colour) => [colour.code, colour.id]));

/**
 * @param {number} value
 * @returns {string}
 */
function encodeCoord(value) {
  const scaled = Math.max(0, Math.min(SCALE, Math.round(value * SCALE)));
  return scaled.toString(36);
}

/**
 * @param {string} value
 * @returns {number|null}
 */
function decodeCoord(value) {
  if (!BASE36.test(value)) return null;
  const scaled = Number.parseInt(value, 36);
  if (!Number.isFinite(scaled)) return null;
  return clamp01(scaled / SCALE);
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function encodeNumber(value) {
  const digits = cleanNumber(value);
  if (!digits) return '';
  if (digits.length > 1 && digits.startsWith('0')) return `~${digits}`;
  return Number.parseInt(digits, 10).toString(36);
}

/**
 * @param {string} value
 * @returns {string}
 */
function decodeNumber(value) {
  if (!value) return '';
  if (value.startsWith('~')) return cleanNumber(value.slice(1));
  if (!BASE36.test(value)) return '';
  const number = Number.parseInt(value, 36);
  if (!Number.isFinite(number)) return '';
  return cleanNumber(String(number));
}

/**
 * @param {Pin[]} pins
 * @param {number} x
 * @param {number} y
 * @param {string|null} colour
 * @param {string} number
 * @param {string|undefined} noteField
 * @returns {void}
 */
function pushPin(pins, x, y, colour, number, noteField) {
  pins.push({
    x: clamp01(x),
    y: clamp01(y),
    colour,
    number: cleanNumber(number),
    caption: decodeField(noteField || '')
      .trim()
      .slice(0, MAX_NOTE),
  });
}

/* Older `#pins=x,y,colour,number,note;…` links are still accepted while the
   app is in development; new links are written in the shorter section format. */
/**
 * @param {string} raw
 * @returns {Pin[]}
 */
function readLegacyBoard(raw) {
  const match = /(?:^|&)pins=([^&]*)/.exec(raw);
  if (!match) return [];
  /** @type {Pin[]} */
  const pins = [];
  for (const tuple of match[1].split(';')) {
    if (!tuple) continue;
    const fields = tuple.split(',');
    if (fields.length < 2) continue;
    /* Number('') and Number('0x10') both produce a number, but neither is a
       coordinate the legacy link format describes. Reject them before clamping. */
    if (!INTEGER.test(fields[0]) || !INTEGER.test(fields[1])) continue;
    const x = Number(fields[0]);
    const y = Number(fields[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const colour = colourFor(fields[2] || '');
    pushPin(pins, x / SCALE, y / SCALE, colour ? colour.id : null, cleanNumber(fields[3] || ''), fields[4]);
    if (pins.length >= MAX_PINS) break;
  }
  return pins;
}

/**
 * @param {unknown} hash
 * @returns {Pin[]}
 */
export function readBoard(hash) {
  const raw = String(hash || '').replace(/^#/, '');
  if (!raw) return [];
  if (/(?:^|&)pins=/.test(raw)) return readLegacyBoard(raw);

  /** @type {Pin[]} */
  const pins = [];
  for (const part of raw.split('&')) {
    const equals = part.indexOf('=');
    if (equals <= 0) continue;
    const key = part.slice(0, equals);
    const isOffPiste = key === OFF_PISTE_CODE;
    const colour = isOffPiste ? null : COLOUR_BY_CODE.get(key);
    if (!isOffPiste && colour === undefined) continue;
    const value = part.slice(equals + 1);
    if (!value) continue;
    for (const tuple of value.split(';')) {
      if (!tuple) continue;
      const fields = tuple.split(',');
      if (fields.length < 2) continue;
      const x = decodeCoord(fields[0]);
      const y = decodeCoord(fields[1]);
      if (x === null || y === null) continue;
      pushPin(pins, x, y, colour ?? null, decodeNumber(fields[2] || ''), fields[3]);
      if (pins.length >= MAX_PINS) return pins;
    }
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
  /** @type {Map<string, { pin: Pin, index: number }[]>} */
  const groups = new Map();
  /** @type {string[]} */
  const order = [];
  pins.forEach((pin, index) => {
    const code = colourFor(pin.colour)?.code || OFF_PISTE_CODE;
    const group = groups.get(code);
    if (group) group.push({ pin, index });
    else {
      groups.set(code, [{ pin, index }]);
      order.push(code);
    }
  });
  if (!order.length) return '';

  let serializedIndex = 0;
  /** @type {number|null} */
  let selectedIndex = null;
  const sections = order.map((code) => {
    const entries = groups.get(code) || [];
    const tuples = entries.map(({ pin, index }) => {
      if (index === selected) selectedIndex = serializedIndex;
      serializedIndex += 1;
      /** @type {string[]} */
      const fields = [encodeCoord(pin.x), encodeCoord(pin.y)];
      const number = encodeNumber(pin.number);
      if (number) fields.push(number);
      if (pin.caption) {
        if (!number) fields.push('');
        fields.push(encodeField(pin.caption));
      }
      return fields.join(',');
    });
    return `${code}=${tuples.join(';')}`;
  });
  const pick =
    selectedIndex !== null && selectedIndex > 0 && selectedIndex < serializedIndex ? `&sel=${selectedIndex}` : '';
  return `#${sections.join('&')}${pick}`;
}

/**
 * @param {unknown} url
 * @returns {boolean}
 */
export function linkIsLong(url) {
  return String(url).length > MAX_HASH;
}

/**
 * Short human-readable link length for the share card, with the long-link
 * warning built in.
 *
 * @param {unknown} url
 * @returns {string}
 */
export function linkLengthNotice(url) {
  const length = String(url || '').length;
  return t(length > MAX_HASH ? 'link.long' : 'link.length', { length });
}

/**
 * Trim and normalise a local-only personal note, dropping line-ending noise
 * and capping it at MAX_PERSONAL_NOTE. Anything other than a string is empty.
 * @param {unknown} value
 * @returns {string}
 */
export function cleanPersonalNote(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/\r\n?/g, '\n').trim().slice(0, MAX_PERSONAL_NOTE);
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
      /** @type {{ x?: unknown, y?: unknown, colour?: unknown, number?: unknown, caption?: unknown, personalNote?: unknown, done?: unknown }} */ (
        raw
      );
    const x = Number(candidate.x);
    const y = Number(candidate.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const colour = colourFor(candidate.colour || '');
    /** @type {Pin} */
    const pin = {
      x: clamp01(x),
      y: clamp01(y),
      colour: colour ? colour.id : null,
      number: cleanNumber(candidate.number || ''),
      caption: String(candidate.caption || '').slice(0, MAX_NOTE),
    };
    const personalNote = cleanPersonalNote(candidate.personalNote);
    if (personalNote) pin.personalNote = personalNote;
    if (candidate.done === true) pin.done = true;
    pins.push(pin);
  }
  return pins;
}
