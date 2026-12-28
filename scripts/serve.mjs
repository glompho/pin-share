/**
 * Local development server for trying the built page on a phone on the same
 * network without deploying to GitHub Pages.
 *
 *   npm run dev
 *
 * Builds once, serves the app shell on 0.0.0.0 with caching disabled, watches
 * `src/` and rebuilds on change. Refresh the phone to see the new build. The
 * service worker is replaced by an unregistering stub so localhost never serves
 * a stale cached page either. Pass `--no-watch` to skip watching and
 * `PORT=8080` (or `--port 8080`) to choose another port.
 */

import { spawnSync } from 'node:child_process';
import { readFileSync, watch } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const BUILD_SCRIPT = resolve(ROOT, 'scripts/build.mjs');
const WATCH = !process.argv.includes('--no-watch');

function portFromArgs() {
  const index = process.argv.indexOf('--port');
  if (index !== -1 && process.argv[index + 1]) return Number(process.argv[index + 1]);
  return Number(process.env.PORT || 4173);
}

const PORT = portFromArgs();
const HOST = process.env.HOST || '0.0.0.0';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
};

/* A development worker that clears the app's shell caches and unregisters
   itself, so a previous localhost visit cannot pin an old page in place. */
const DEV_SW = `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => key.startsWith('pinboard-shell-')).map((key) => caches.delete(key)),
      );
      await self.registration.unregister();
    })(),
  );
});
`;

function build() {
  const result = spawnSync(process.execPath, [BUILD_SCRIPT], { cwd: ROOT, encoding: 'utf8' });
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || 'build failed').trim();
    console.error(`[build] failed at ${new Date().toLocaleTimeString()}\n${detail}`);
    return false;
  }
  console.log(`[build] rebuilt index.html at ${new Date().toLocaleTimeString()} — refresh to see it`);
  return true;
}

function resolveRequest(pathname) {
  let path = pathname;
  if (path.startsWith('/pin-share/')) path = path.slice('/pin-share'.length);
  if (path === '/') return 'index.html';
  if (path === '/sw.js') return 'sw.js';
  if (path === '/index.html' || path === '/manifest.webmanifest') return path.slice(1);
  if (/^\/icons\/[A-Za-z0-9._-]+\.png$/.test(path)) return path.slice(1);
  return null;
}

const server = createServer((request, response) => {
  const url = new URL(request.url || '/', 'http://localhost');
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    pathname = url.pathname;
  }
  if (pathname === '/pin-share') {
    response.writeHead(308, { Location: '/pin-share/' });
    response.end();
    return;
  }
  const relative = resolveRequest(pathname);

  const headers = {
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    Pragma: 'no-cache',
    Expires: '0',
    'Service-Worker-Allowed': '/',
  };

  if (!relative) {
    response.writeHead(404, { ...headers, 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Not here');
    return;
  }

  if (relative === 'sw.js') {
    response.writeHead(200, { ...headers, 'Content-Type': TYPES['.js'] });
    response.end(DEV_SW);
    return;
  }

  try {
    const body = readFileSync(resolve(ROOT, relative));
    response.writeHead(200, {
      ...headers,
      'Content-Type': TYPES[extname(relative).toLowerCase()] || 'application/octet-stream',
    });
    response.end(body);
  } catch {
    response.writeHead(404, { ...headers, 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Not here');
  }
});

function lanAddresses() {
  const addresses = [];
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries || []) {
      if (entry.family === 'IPv4' && !entry.internal) addresses.push(entry.address);
    }
  }
  return addresses;
}

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use — try PORT=${PORT + 1} npm run dev`);
  } else {
    console.error(error.message);
  }
  process.exit(1);
});

build();

server.listen(PORT, HOST, () => {
  console.log(`\nLocal:   http://localhost:${PORT}/`);
  for (const address of lanAddresses()) {
    console.log(`Phone:   http://${address}:${PORT}/`);
  }
  console.log('\nSame Wi-Fi as your phone. Ctrl+C to stop.\n');
});

if (WATCH) {
  let timer = null;
  const scheduleBuild = () => {
    clearTimeout(timer);
    timer = setTimeout(build, 150);
  };

  try {
    const watcher = watch(resolve(ROOT, 'src'), { recursive: true }, scheduleBuild);
    watcher.on('error', () => {});
  } catch (error) {
    console.warn(`[watch] unavailable: ${error.message}`);
  }
}
