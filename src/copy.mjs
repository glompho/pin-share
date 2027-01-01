// @ts-check
import data from './copy/en.json' with { type: 'json' };

/** @type {Record<string, string>} */
const copy = /** @type {Record<string, string>} */ (data);

/**
 * Look up a copy string and replace `{name}` placeholders.
 *
 * @param {string} key
 * @param {Record<string, string|number>} [vars]
 * @returns {string}
 */
export function t(key, vars = {}) {
  const message = copy[key];
  if (typeof message !== 'string') throw new Error(`Missing copy key: ${key}`);
  return message.replace(/\{([A-Za-z0-9_]+)\}/g, (_, name) => {
    if (!(name in vars)) throw new Error(`Missing copy value "${name}" for ${key}`);
    return String(vars[name]);
  });
}

export { copy };
