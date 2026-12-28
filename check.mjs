/**
 * Full browser regression suite.
 *
 * The checks live in named suites under scripts/checks/. Each suite resets its
 * own storage, preferences and viewport through the harness, so it can run
 * alone (`node check.mjs links`) or in any order. Adding a check means opening
 * the suite it belongs to, not editing this file.
 */

import * as collections from './scripts/checks/collections.mjs';
import * as composer from './scripts/checks/composer.mjs';
import { createHarness } from './scripts/checks/harness.mjs';
import * as links from './scripts/checks/links.mjs';
import * as markers from './scripts/checks/markers.mjs';
import * as mobile from './scripts/checks/mobile.mjs';

const SUITES = { links, composer, markers, collections, mobile };
const requested = process.argv.slice(2).filter((arg) => !arg.startsWith('-'));
const unknown = requested.filter((name) => !(name in SUITES));
if (unknown.length) {
  console.error(`Unknown suite: ${unknown.join(', ')}. Choose from: ${Object.keys(SUITES).join(', ')}`);
  process.exit(1);
}
const names = requested.length ? requested : Object.keys(SUITES);

const h = await createHarness();
for (const name of names) {
  console.log(`\n# ${name}`);
  await SUITES[name].run(h);
}

process.exit((await h.finish()) ? 1 : 0);
