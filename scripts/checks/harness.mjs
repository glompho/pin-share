/**
 * Shared browser-check harness.
 *
 * Every browser suite starts the same way: open a page, use a desktop viewport,
 * keep motion reduced so checks can wait on state instead of timers, collect
 * console/page errors and requests, and print a consistent PASS/FAIL line.
 * Keeping that here means a suite file holds only its checks.
 */
import { fileURLToPath } from 'node:url';
import { closeBrowser, openBrowser } from '../chrome.mjs';

const SCREENSHOTS = process.argv.includes('--screenshots');

export async function createHarness({
  width = 1440,
  height = 900,
  deviceScaleFactor = 1,
  isMobile = false,
  hasTouch = false,
} = {}) {
  const session = await openBrowser();
  const { browser } = session;
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor, isMobile, hasTouch });
  /* The checks care about states, not travel time. Reduced motion also keeps
     the map's camera and marker placement immediate, so a settle is one turn
     of the event loop rather than a fixed sleep. */
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);

  const errors = [];
  const requests = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('request', (req) => requests.push(req.url()));

  const url = new URL('../../index.html', import.meta.url).href;
  const idleOn = (target) => target.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0)));
  const idle = () => idleOn(page);

  const results = [];
  const check = (name, ok, detail = '') => {
    results.push({ name, ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
  };

  /* Start a section with no saved collections, but leaving the display
     preferences alone: snapping, pin mode and labels are set by whoever is
     testing them and are not cleared behind its back. */
  const resetBoard = () =>
    page.evaluate(() => {
      localStorage.removeItem('pinboard.collections.v1');
      localStorage.removeItem('pinboard.saved.v1');
      /* The card remembers being put away, so a section that hid it would leave it
       hidden for every section after; sections start with it open. */
      localStorage.removeItem('pinboard.card.v1');
    });

  /* Reset every saved collection and preference, then reload the page so the
     app starts from a known state. Suites call begin() at the top, so each one
     can run alone, in any order, or after another left drafts and viewports. */
  const begin = async ({
    width = 1440,
    height = 900,
    deviceScaleFactor = 1,
    isMobile = false,
    hasTouch = false,
    snap = false,
    labels = true,
    card = true,
    pinMode = 'pin',
    target = url,
  } = {}) => {
    await page.setViewport({ width, height, deviceScaleFactor, isMobile, hasTouch });
    await page.goto(url, { waitUntil: 'load' });
    await page.evaluate(
      (prefs) => {
        for (const key of Object.keys(localStorage)) {
          if (key.startsWith('pinboard.')) localStorage.removeItem(key);
        }
        localStorage.setItem('pinboard.snap.v1', prefs.snap ? '1' : '0');
        localStorage.setItem('pinboard.labels.v1', prefs.labels ? '1' : '0');
        localStorage.setItem('pinboard.card.v1', prefs.card ? '1' : '0');
        localStorage.setItem('pinboard.pins.v1', prefs.pinMode);
      },
      { snap, labels, card, pinMode },
    );
    await page.goto(target, { waitUntil: 'load' });
  };

  /* Screenshots are opt-in (npm run docs) and resolve next to the repo root, not
     the working directory, so a test run never dirties the tree. */
  const shot = async (name) => {
    if (!SCREENSHOTS) return;
    await page.evaluate(() => {
      document.getElementById('toast').style.visibility = 'hidden';
    });
    await page.screenshot({ path: fileURLToPath(new URL(`../../docs/${name}`, import.meta.url)) });
    await page.evaluate(() => {
      document.getElementById('toast').style.visibility = '';
    });
  };

  /* Delete, Move and Edit live in the pin card's header menu. Open it first
     unless a previous click (arming Delete) left it open. */
  const cardAction = async (target, id) => {
    const open = await target.evaluate(() => !document.getElementById('cardMenu').hidden);
    if (!open) {
      await target.click('#cardMenuBtn');
      await idleOn(target);
    }
    await target.click(`#${id}`);
  };

  /* Click Rename or Delete on a collection row: directly when it is shown on the
     row, otherwise through the ⋯ menu after opening it. */
  const rowAction = async (target, rowSelector, actionClass) => {
    const where = await target.evaluate(
      (sel, act) => {
        const row = document.querySelector(sel);
        if (!row) return 'missing';
        const inline = row.querySelector(`.collec__inline .${act}`);
        if (inline && getComputedStyle(inline.parentElement).display !== 'none') {
          inline.click();
          return 'inline';
        }
        const menu = row.querySelector('.collec__menu');
        if (menu && getComputedStyle(menu).display !== 'none') return 'menu';
        const more = row.querySelector('.collec__more');
        if (more) more.click();
        return 'open';
      },
      rowSelector,
      actionClass,
    );
    if (where === 'open') await idleOn(target);
    if (where === 'menu' || where === 'open') {
      await target.click(`${rowSelector} .collec__menu .${actionClass}`);
    }
    return where;
  };

  /* Wait for the map to stop animating and the markers to settle. */
  const settle = async () => {
    await page.waitForFunction(() => !document.getElementById('stage').classList.contains('is-animating'), {
      timeout: 5000,
    });
    await idle();
  };

  const nonFileRequests = () =>
    requests.filter((u) => !u.startsWith('file://') && !u.startsWith('data:') && !u.startsWith('blob:'));

  const summarise = () => {
    const failed = results.filter((result) => !result.ok);
    console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
    if (failed.length) console.log(failed.map((item) => `  ✗ ${item.name} (${item.detail})`).join('\n'));
    return failed;
  };

  const finish = async () => {
    const failed = summarise();
    await page.close();
    await closeBrowser(session);
    return failed.length;
  };

  return {
    session,
    browser,
    page,
    url,
    errors,
    requests,
    results,
    check,
    idleOn,
    idle,
    resetBoard,
    begin,
    shot,
    cardAction,
    rowAction,
    settle,
    nonFileRequests,
    summarise,
    finish,
  };
}
