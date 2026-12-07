/**
 * Builds the single-file page: index.html = template + the hand-drawn plan.
 *
 *   node build.mjs
 *
 * The map is inlined rather than linked so the page is one portable file —
 * no server, no assets, no build step for whoever receives it. The SVG already
 * carries the Excalifont as a data URI, so the headings and the plan labels
 * share one embedded font.
 */
import { readFileSync, writeFileSync, statSync } from 'node:fs';

const here = new URL('.', import.meta.url);
const templateUrl = new URL('src/index.template.html', here);
const mapUrl = new URL('src/map.svg', here);
const outUrl = new URL('index.html', here);

const template = readFileSync(templateUrl, 'utf8');

let svg = readFileSync(mapUrl, 'utf8')
  .replace(/^<\?xml[\s\S]*?\?>\s*/, '')
  .replace(/<!DOCTYPE[\s\S]*?>\s*/, '')
  .trim();

if (!svg.startsWith('<svg')) throw new Error('map.svg did not start with an <svg> element');
svg = svg.replace(/^<svg\b/, '<svg aria-hidden="true" focusable="false"');

if (!template.includes('<!--MAP-->')) throw new Error('template is missing the <!--MAP--> placeholder');

const html = template.replace('<!--MAP-->', svg);

const external = /<script[^>]+src=|<link[^>]+href=["'](?!data:)|@import|url\((?!["']?data:)/;
if (external.test(html.replace(/<!--[\s\S]*?-->/g, ''))) {
  throw new Error('the built page still references an external asset');
}

writeFileSync(outUrl, html);

const kb = (n) => `${(n / 1024).toFixed(1)} kB`;
console.log(`map.svg      ${kb(statSync(mapUrl).size)}`);
console.log(`index.html   ${kb(statSync(outUrl).size)} · one file, no requests`);
