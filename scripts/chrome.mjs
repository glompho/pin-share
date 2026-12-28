/**
 * Find or launch a Chrome for the browser checks.
 *
 * If a DevTools endpoint is already listening (PIN_SHARE_CDP, defaulting to
 * http://127.0.0.1:9222) it is reused. Otherwise Chrome is launched through
 * puppeteer's installed-channel discovery, or from CHROME_PATH. Setting
 * PIN_SHARE_FRESH=1 always launches a private browser, which the parallel suite
 * runner uses so workers cannot share localStorage.
 *
 * `openBrowser` returns `{ browser, launched }`; pass that object back to
 * `closeBrowser` so an owned browser is closed but a shared one is only
 * disconnected from.
 */
import puppeteer from 'puppeteer-core';

const CDP = process.env.PIN_SHARE_CDP || 'http://127.0.0.1:9222';

async function attach() {
  try {
    return await puppeteer.connect({ browserURL: CDP, defaultViewport: null });
  } catch {
    return null;
  }
}

async function launch() {
  const options = {
    headless: true,
    defaultViewport: null,
    args: ['--no-first-run', '--no-default-browser-check'],
  };
  /* CI runners are often containers, where Chrome's sandbox and /dev/shm need
     a nudge; local runs keep the defaults. */
  if (process.env.CI) options.args.push('--no-sandbox', '--disable-dev-shm-usage');
  if (process.env.CHROME_PATH) options.executablePath = process.env.CHROME_PATH;
  else options.channel = 'chrome';

  try {
    return await puppeteer.launch(options);
  } catch (error) {
    throw new Error(
      'Could not start Chrome. Install Chrome/Chromium, set CHROME_PATH to its binary, ' +
        `or start one with --remote-debugging-port=9222 (PIN_SHARE_CDP). ${error.message}`,
    );
  }
}

export async function openBrowser() {
  if (process.env.PIN_SHARE_FRESH !== '1') {
    const attached = await attach();
    if (attached) return { browser: attached, launched: false };
  }
  return { browser: await launch(), launched: true };
}

export async function closeBrowser(session) {
  const { browser, launched } = session;
  if (!browser) return;
  if (launched) await browser.close();
  else browser.disconnect();
}
