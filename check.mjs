/**
 * Full browser regression suite.
 *
 * The checks live in named suites under scripts/checks/; this file starts one
 * browser on a clean page and runs the suites in order, because later sections
 * rely on the saved state and viewport left by earlier ones. Adding a check
 * means opening the suite it belongs to, not editing this file.
 */

import * as collections from './scripts/checks/collections.mjs';
import * as composer from './scripts/checks/composer.mjs';
import { createHarness } from './scripts/checks/harness.mjs';
import * as links from './scripts/checks/links.mjs';
import * as markers from './scripts/checks/markers.mjs';
import * as mobile from './scripts/checks/mobile.mjs';

const h = await createHarness();
const { page, url, resetBoard } = h;

// Start from a clean slate: the labels preference and remembered name survive runs.
await page.goto(url, { waitUntil: 'load' });
await resetBoard();
// Snapping moves a tap onto a wall; the placement checks below assert exact
// coordinates, so they run with it off. Section 10 turns it back on.
await page.evaluate(() => localStorage.setItem('pinboard.snap.v1', '0'));
await page.reload({ waitUntil: 'load' });

for (const suite of [links, composer, markers, collections, mobile]) {
  await suite.run(h);
}

process.exit((await h.finish()) ? 1 : 0);
