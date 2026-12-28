/**
 * Shared shapes for the pure modules and their tests. This file is only read
 * by the type checker and editors; it has no runtime code.
 *
 * @typedef {Object} Pin
 * @property {number} x Normalised 0–1 across the plan
 * @property {number} y Normalised 0–1 down the plan
 * @property {string|null} colour Circuit id, or null for Off-piste
 * @property {string} number Digits, or empty
 * @property {string} caption Note text, capped at MAX_NOTE
 */

/**
 * @typedef {Object} Colour
 * @property {string} id Id that travels in the URL
 * @property {string} label Display name
 * @property {string[]} colours One or two swatch colours
 * @property {string} ink Text colour on the swatch
 */

/**
 * @typedef {Object} Collection
 * @property {string} id
 * @property {string} name
 * @property {number} savedAt Last save time (ms)
 * @property {number} createdAt Creation time (ms)
 * @property {Pin[]} pins
 * @property {string} [importedFrom]
 * @property {string} [importedVersion]
 */

/**
 * @typedef {Object} Store
 * @property {string|null} current
 * @property {Collection[]} items
 */

/**
 * The slice of Web Storage the store needs, so tests can pass a fake.
 *
 * @typedef {Object} KeyValueStorage
 * @property {(key: string) => string|null} getItem
 * @property {(key: string, value: string) => void} setItem
 * @property {(key: string) => void} removeItem
 */

export {};
