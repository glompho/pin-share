/* Render the home-screen icons from src/icon.svg. Run with `npm run icons`
   after editing the drawing; the PNGs are committed with the page. */
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { openBrowser, closeBrowser } from './chrome.mjs';

const svg = await readFile(new URL('../src/icon.svg', import.meta.url), 'utf8');
const outDir = new URL('../icons/', import.meta.url);
await mkdir(outDir, { recursive: true });

const outputs = [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  /* The drawing keeps its pin inside the maskable safe zone, so the same
     master serves the maskable slot without a second composition. */
  ['icon-maskable-512.png', 512],
  ['apple-touch-icon.png', 180],
];

const session = await openBrowser();
try {
  const page = await session.browser.newPage();
  for (const [name, size] of outputs) {
    await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 });
    await page.setContent(
      `<style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#f2f3ef}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
      { waitUntil: 'load' },
    );
    await page.screenshot({
      path: fileURLToPath(new URL(name, outDir)),
      type: 'png',
      omitBackground: false,
    });
    console.log(`icons/${name}  ${size}×${size}`);
  }
  await page.close();
} finally {
  await closeBrowser(session);
}
