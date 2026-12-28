/**
 * Full browser regression suite.
 *
 * The checks live in named suites under scripts/checks/ and are registered in
 * scripts/checks/suites.mjs. Each suite resets its own storage, preferences
 * and viewport through the harness, so it can run alone (`node scripts/check.mjs
 * links`) or in any order. Adding a check means opening the suite it belongs
 * to, not editing this file.
 */

import { createHarness } from './checks/harness.mjs';
import { suites } from './checks/suites.mjs';

const requested = process.argv.slice(2).filter((arg) => !arg.startsWith('-'));
const unknown = requested.filter((name) => !(name in suites));
if (unknown.length) {
  console.error(`Unknown suite: ${unknown.join(', ')}. Choose from: ${Object.keys(suites).join(', ')}`);
  process.exit(1);
}
const names = requested.length ? requested : Object.keys(suites);

const h = await createHarness();
for (const name of names) {
  console.log(`\n# ${name}`);
  await suites[name].run(h);
}

process.exit((await h.finish()) ? 1 : 0);
