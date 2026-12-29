/**
 * Hosted-shell checks: installation metadata, offline launch and the silent
 * update. Service workers only run over HTTP(S), so this suite runs against a
 * throwaway localhost server instead of the file:// page the other browser
 * suites use. Most of the app is still tested from disk by `npm run check`.
 */

import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createReporter } from './checks/report.mjs';
import { closeBrowser, openBrowser } from './chrome.mjs';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const MOUNT = '/pin-share/';
const indexSource = await readFile(resolve(ROOT, 'index.html'), 'utf8');
const swSource = await readFile(resolve(ROOT, 'sw.js'), 'utf8');
const cacheMatch = /^const CACHE = '([^']+)';$/m.exec(swSource);
if (!cacheMatch) throw new Error('sw.js has no `const CACHE = ...` line');
const CACHE = cacheMatch[1];

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
};

/* The server can serve the next version of the page and worker without a
   rebuild: version B is the built page plus a marker, and its worker differs
   only by a comment so the browser has a new script to install. */
let version = 'A';
const pageFor = (name) => indexSource.replace('<head>', `<head><meta name="shell-version" content="${name}">`);

const server = createServer(async (request, response) => {
  try {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    if (pathname === MOUNT.slice(0, -1)) {
      response.writeHead(308, { Location: MOUNT });
      response.end();
      return;
    }
    if (!pathname.startsWith(MOUNT)) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Not here');
      return;
    }

    const relative = decodeURIComponent(pathname.slice(MOUNT.length)) || 'index.html';
    const file = resolve(ROOT, relative);
    if (file !== ROOT && !file.startsWith(`${ROOT}${sep}`)) {
      response.writeHead(403);
      response.end();
      return;
    }

    const headers = { 'Cache-Control': 'no-store' };
    if (relative === 'index.html') {
      response.writeHead(200, { ...headers, 'Content-Type': TYPES['.html'] });
      response.end(pageFor(version));
      return;
    }
    if (relative === 'sw.js') {
      response.writeHead(200, { ...headers, 'Content-Type': TYPES['.js'] });
      response.end(swSource + (version === 'B' ? '\n/* next deploy */\n' : ''));
      return;
    }

    const body = await readFile(file);
    response.writeHead(200, {
      ...headers,
      'Content-Type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream',
    });
    response.end(body);
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Not here');
  }
});

await new Promise((resolveReady) => server.listen(0, '127.0.0.1', resolveReady));
const origin = `http://127.0.0.1:${server.address().port}`;
const appUrl = `${origin}${MOUNT}`;
const settle = () => new Promise((resolveTick) => setTimeout(resolveTick, 0));

const { check, summarise } = createReporter();

async function waitFor(read, label, timeout = 15000) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    try {
      last = await read();
      if (last) return last;
    } catch (error) {
      last = error.message;
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 60));
  }
  throw new Error(`Timed out waiting for ${label} (${JSON.stringify(last)})`);
}

const errors = [];
const requests = [];
function watch(page) {
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('request', (request) => requests.push(request.url()));
}

const pngSize = (buffer) => ({ width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) });
const cacheState = (page) =>
  page.evaluate(async () => {
    const names = (await caches.keys()).filter((name) => name.startsWith('pinboard-shell-'));
    const entries = {};
    for (const name of names) {
      const cache = await caches.open(name);
      entries[name] = (await cache.keys()).map((request) => new URL(request.url).pathname);
    }
    return { names, entries };
  });

let session;
let context;
try {
  session = await openBrowser();
  context = await session.browser.createBrowserContext();
  const page = await context.newPage();
  watch(page);
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);

  const boardHash = '#u=3xx,3my,o,Offline+launch&g=2e4,4s8,7,Second';
  await page.goto(`${appUrl}${boardHash}`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');

  await waitFor(
    () => page.evaluate(() => Boolean(navigator.serviceWorker?.controller)),
    'the service worker to control the page',
  );
  const shell = await waitFor(async () => {
    const state = await cacheState(page);
    return state.entries[CACHE] && state.entries[CACHE].length >= 6 ? state : null;
  }, 'the shell cache to fill');

  const cachedPaths = shell.entries[CACHE];
  const expectedPaths = [
    `${MOUNT}index.html`,
    `${MOUNT}manifest.webmanifest`,
    `${MOUNT}icons/icon-192.png`,
    `${MOUNT}icons/icon-512.png`,
    `${MOUNT}icons/icon-maskable-512.png`,
    `${MOUNT}icons/apple-touch-icon.png`,
  ];
  check(
    'first visit registers the worker and caches the whole shell',
    expectedPaths.every((path) => cachedPaths.includes(path)),
    JSON.stringify(cachedPaths),
  );
  check(
    'hosted page links its manifest and touch icon',
    await page.evaluate(
      (base) =>
        document.querySelector('link[rel="manifest"]')?.href === `${base}manifest.webmanifest` &&
        document.querySelector('link[rel="apple-touch-icon"]')?.href === `${base}icons/apple-touch-icon.png`,
      appUrl,
    ),
  );

  const manifestHref = await page.evaluate(() => document.querySelector('link[rel="manifest"]').href);
  const manifest = await (await fetch(manifestHref)).json();
  const manifestShape = {
    name: manifest.name === 'Works Pins — The Climbing Works',
    short: manifest.short_name === 'Works Pins',
    display: manifest.display === 'standalone',
    start: new URL(manifest.start_url, manifestHref).href === appUrl,
    scope: new URL(manifest.scope, manifestHref).href === appUrl,
  };
  check(
    'manifest starts and scopes the board as an installed app',
    Object.values(manifestShape).every(Boolean),
    JSON.stringify(manifestShape),
  );

  const icons = [];
  for (const entry of manifest.icons || []) {
    const response = await fetch(new URL(entry.src, manifestHref));
    icons.push({
      src: entry.src,
      sizes: entry.sizes,
      purpose: entry.purpose,
      status: response.status,
      ...pngSize(Buffer.from(await response.arrayBuffer())),
    });
  }
  const any192 = icons.find((icon) => icon.purpose === 'any' && icon.sizes === '192x192');
  const any512 = icons.find((icon) => icon.purpose === 'any' && icon.sizes === '512x512');
  const mask512 = icons.find((icon) => icon.purpose === 'maskable' && icon.sizes === '512x512');
  check(
    'manifest icons exist at their declared sizes',
    icons.length === 3 &&
      any192?.width === 192 &&
      any192?.height === 192 &&
      any192.status === 200 &&
      any512?.width === 512 &&
      any512?.height === 512 &&
      any512.status === 200 &&
      mask512?.width === 512 &&
      mask512?.height === 512 &&
      mask512.status === 200,
    JSON.stringify(icons),
  );
  const touch = await fetch(`${appUrl}icons/apple-touch-icon.png`);
  const touchSize = pngSize(Buffer.from(await touch.arrayBuffer()));
  check(
    'Apple touch icon is a 180px PNG',
    touch.status === 200 && touchSize.width === 180 && touchSize.height === 180,
    JSON.stringify(touchSize),
  );

  const cdp = await page.createCDPSession();
  const parsed = await cdp.send('Page.getAppManifest');
  check('browser reads the manifest without errors', parsed.errors.length === 0, JSON.stringify(parsed.errors));
  const installability = await cdp.send('Page.getInstallabilityErrors');
  /* A private testing context is itself the only blocker Chrome reports; every
     page, manifest and worker requirement has to pass. */
  const otherInstallErrors = installability.installabilityErrors.filter((error) => error.errorId !== 'in-incognito');
  check(
    'browser finds no installability problems beyond private browsing',
    otherInstallErrors.length === 0,
    JSON.stringify(installability.installabilityErrors),
  );
  await cdp.detach();

  const online = await page.evaluate(() => ({
    version: document.querySelector('meta[name="shell-version"]')?.content,
    title: document.getElementById('spotTitle').textContent,
    pins: document.querySelectorAll('.pin').length,
    updateHidden: document.getElementById('collectionsUpdate').hidden,
  }));
  check(
    'first online launch shows the current version and board with no update notice',
    online.version === 'A' && online.title === 'Murple 24' && online.pins === 2 && online.updateHidden,
    JSON.stringify(online),
  );

  /* Offline launch: a new document at another shared-board link. Nothing about
     that hash was cached; the same shell reads it. */
  const offline = await context.newPage();
  watch(offline);
  await offline.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await offline.setOfflineMode(true);
  const offlineHash = '#b=rs,1jk,1,Offline+only';
  await offline.goto(`${appUrl}${offlineHash}`, { waitUntil: 'load' });
  await offline.waitForSelector('.pin');
  const fromCache = await offline.evaluate(() => ({
    version: document.querySelector('meta[name="shell-version"]')?.content,
    title: document.getElementById('spotTitle').textContent,
    caption: document.getElementById('spotCaption').textContent,
    hash: location.hash,
    controller: Boolean(navigator.serviceWorker?.controller),
  }));
  check(
    'offline launch opens a shared board from the cached shell',
    fromCache.version === 'A' &&
      fromCache.title === 'Blue 1' &&
      fromCache.caption === 'Offline only' &&
      fromCache.hash === offlineHash &&
      fromCache.controller,
    JSON.stringify(fromCache),
  );

  /* Make a stale cache and mark the open document, then publish version B.
     The first launch after the deploy still gets A straight from cache; B is
     fetched behind it and becomes the next launch. */
  await page.evaluate(async () => {
    window.__stillHere = 'launch-one';
    const stale = await caches.open('pinboard-shell-v0');
    await stale.put(new URL('./obsolete', location.href).href, new Response('old'));
  });
  const savedBefore = await page.evaluate(() => JSON.parse(localStorage.getItem('pinboard.collections.v1')));
  version = 'B';

  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('.pin');
  const firstLaunch = await page.evaluate(() => {
    window.__stillHere = 'launch-one';
    return {
      version: document.querySelector('meta[name="shell-version"]')?.content,
      pins: document.querySelectorAll('.pin').length,
    };
  });
  check(
    'first launch after a deploy still opens the cached version immediately',
    firstLaunch.version === 'A' && firstLaunch.pins === 2,
    JSON.stringify(firstLaunch),
  );

  await waitFor(
    () =>
      page.evaluate(async (cacheName) => {
        const names = await caches.keys();
        if (names.includes('pinboard-shell-v0')) return false;
        const cache = await caches.open(cacheName);
        const response = await cache.match(new URL('./index.html', location.href).href);
        if (!response) return false;
        return (await response.text()).includes('name="shell-version" content="B"');
      }, CACHE),
    'version B to download and the stale cache to clear',
  );

  const silent = await page.evaluate(() => ({
    version: document.querySelector('meta[name="shell-version"]')?.content,
    stillHere: window.__stillHere,
    caches: document.title,
  }));
  check(
    'update downloads behind the open page without reloading it',
    silent.version === 'A' && silent.stillHere === 'launch-one',
    JSON.stringify(silent),
  );
  const afterUpdate = await cacheState(page);
  check(
    'old shell caches are cleared after the update',
    afterUpdate.names.length === 1 && afterUpdate.names[0] === CACHE,
    JSON.stringify(afterUpdate.names),
  );
  await waitFor(
    () => page.evaluate(() => !document.getElementById('collectionsUpdate').hidden),
    'the update notice in Share & save',
  );
  await page.evaluate(() => document.getElementById('savedBtn').click());
  await page.waitForSelector('#collections[open]');
  const updateNotice = await page.evaluate(() => {
    const note = document.getElementById('collectionsUpdate');
    return {
      text: note.textContent,
      shown: !note.hidden && note.getBoundingClientRect().height > 0,
      savedDot: document.getElementById('savedBtn').classList.contains('has-warning'),
    };
  });
  check(
    'Share & save carries a quiet passive notice that the new version loads next launch',
    updateNotice.shown &&
      /new version/i.test(updateNotice.text) &&
      /next time/i.test(updateNotice.text) &&
      !updateNotice.savedDot,
    JSON.stringify(updateNotice),
  );
  await page.keyboard.press('Escape');

  const nextLaunch = await context.newPage();
  watch(nextLaunch);
  await nextLaunch.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await nextLaunch.setOfflineMode(true);
  await nextLaunch.goto(`${appUrl}${boardHash}`, { waitUntil: 'load' });
  await nextLaunch.waitForSelector('.pin');
  await settle();
  const rolled = await nextLaunch.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1'));
    return {
      version: document.querySelector('meta[name="shell-version"]')?.content,
      title: document.getElementById('spotTitle').textContent,
      pins: document.querySelectorAll('.pin').length,
      updateHidden: document.getElementById('collectionsUpdate').hidden,
      collections: store.items.map((item) => ({ name: item.name, pins: item.pins.length })),
    };
  });
  check(
    'next launch, even offline, opens the new version with no update notice',
    rolled.version === 'B' && rolled.title === 'Murple 24' && rolled.pins === 2 && rolled.updateHidden,
    JSON.stringify(rolled),
  );
  check(
    'collections survive the update',
    rolled.collections.length === savedBefore.items.length &&
      savedBefore.items.every((before) => {
        const after = rolled.collections.find((item) => item.name === before.name);
        return after && after.pins === before.pins.length;
      }),
    JSON.stringify({
      before: savedBefore.items.map((item) => [item.name, item.pins.length]),
      after: rolled.collections,
    }),
  );

  check('hosted pages log no errors', errors.length === 0, errors.join(' | '));
  check(
    'hosted pages request only the local shell and no external host',
    requests.every((url) => url.startsWith(origin) || url.startsWith('data:') || url.startsWith('blob:')),
    requests
      .filter((url) => !(url.startsWith(origin) || url.startsWith('data:') || url.startsWith('blob:')))
      .join(', '),
  );
  await offline.close();
  await nextLaunch.close();
} finally {
  if (context) await context.close();
  if (session) await closeBrowser(session);
  await new Promise((resolveClose) => server.close(resolveClose));
}

const failed = summarise();
process.exit(failed.length ? 1 : 0);
