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
import { createReporter } from './report.mjs';

const SCREENSHOTS = process.argv.includes('--screenshots');
export const VIEWPORTS = {
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
  phone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  narrowPhone: { width: 360, height: 780, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  landscapePhone: { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  smallPhone: { width: 480, height: 320, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
const DESKTOP_VIEWPORT = VIEWPORTS.desktop;

/**
 * Count pins in a link hash. By default every non-selection section counts;
 * pass a predicate when a suite checks a specific section shape.
 * @param {string} hash
 * @param {(part: string) => boolean} [include]
 * @returns {number}
 */
export function countHashPins(hash, include = (part) => !part.startsWith('sel=')) {
  return hash
    .replace(/^#/, '')
    .split('&')
    .filter(include)
    .reduce((count, part) => count + (part.split('=')[1] || '').split(';').filter(Boolean).length, 0);
}

export async function createHarness({
  width = DESKTOP_VIEWPORT.width,
  height = DESKTOP_VIEWPORT.height,
  deviceScaleFactor = DESKTOP_VIEWPORT.deviceScaleFactor,
  isMobile = DESKTOP_VIEWPORT.isMobile,
  hasTouch = DESKTOP_VIEWPORT.hasTouch,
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

  const { results, check, summarise } = createReporter();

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
    width = DESKTOP_VIEWPORT.width,
    height = DESKTOP_VIEWPORT.height,
    deviceScaleFactor = DESKTOP_VIEWPORT.deviceScaleFactor,
    isMobile = DESKTOP_VIEWPORT.isMobile,
    hasTouch = DESKTOP_VIEWPORT.hasTouch,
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
      document.getElementById('toastStack').style.visibility = 'hidden';
    });
    await page.screenshot({ path: fileURLToPath(new URL(`../../docs/${name}`, import.meta.url)) });
    await page.evaluate(() => {
      document.getElementById('toastStack').style.visibility = '';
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
     row, otherwise through the ... menu after opening it. */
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

  const fileShellState = () =>
    page.evaluate(() => ({
      manifest: Boolean(document.querySelector('link[rel="manifest"]')),
      touch: Boolean(document.querySelector('link[rel="apple-touch-icon"]')),
      controller: 'serviceWorker' in navigator ? Boolean(navigator.serviceWorker.controller) : false,
    }));

  /** Feed a payload (or JSON text) through the sheet's hidden import input. */
  const sendImportFile = (payload) => {
    const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
    return page.evaluate((content) => {
      const input = document.getElementById('importFile');
      const file = new File([content], 'collections.json', { type: 'application/json' });
      const dt = new DataTransfer();
      dt.items.add(file);
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, text);
  };

  /** Record navigator.share payloads on `window[prop]`. */
  const stubShare = (prop = '__shared') =>
    page.evaluate((name) => {
      window[name] = null;
      Object.defineProperty(navigator, 'share', {
        value: async (data) => {
          window[name] = data;
        },
        configurable: true,
      });
    }, prop);

  /** Record clipboard writes on `window[prop]`. */
  const stubClipboard = (prop = '__copied') =>
    page.evaluate((name) => {
      window[name] = null;
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (text) => {
            window[name] = text;
          },
        },
        configurable: true,
      });
    }, prop);

  /** Make writes to one storage key throw until window.__restoreSetItem() runs. */
  const failStorageWrites = (key = 'pinboard.collections.v1') =>
    page.evaluate((storageKey) => {
      const real = Storage.prototype.setItem;
      window.__restoreSetItem = () => {
        Storage.prototype.setItem = real;
      };
      Storage.prototype.setItem = function patched(name, value) {
        if (name === storageKey) throw new DOMException('full', 'QuotaExceededError');
        return real.call(this, name, value);
      };
    }, key);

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
    fileShellState,
    sendImportFile,
    stubShare,
    stubClipboard,
    failStorageWrites,
    viewports: VIEWPORTS,
    countHashPins,
    summarise,
    finish,
  };
}
