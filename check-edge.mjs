import { fileURLToPath } from 'node:url';
import { openBrowser, closeBrowser } from './scripts/chrome.mjs';

const session = await openBrowser();
const browser = session.browser;
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
const url = new URL('index.html', import.meta.url).href;

/* Screenshots are opt-in (npm run docs) and resolve next to this file. */
const wantScreenshots = process.argv.includes('--screenshots');
const shot = async (name) => {
  if (!wantScreenshots) return;
  await page.evaluate(() => { document.getElementById('toast').style.visibility = 'hidden'; });
  await page.screenshot({ path: fileURLToPath(new URL(`docs/${name}`, import.meta.url)) });
  await page.evaluate(() => { document.getElementById('toast').style.visibility = ''; });
};
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
};
const idle = () => page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0)));
/* Wait for the map to stop animating and the markers to settle. */
const settle = async () => {
  await page.waitForFunction(
    () => !document.getElementById('stage').classList.contains('is-animating'),
    { timeout: 5000 },
  );
  await idle();
};

/* unicode + plus + html in the caption */
const tricky = 'Crimp <b>not bold</b> & 50% + “quotes” 😀';
const hash = `#pins=8750,8600,irn-bru,,${encodeURIComponent(tricky).replace(/%20/g, '+')}`;
await page.goto(url + hash, { waitUntil: 'load' });
await page.waitForSelector('.pin');
const escaped = await page.evaluate(() => ({
  caption: document.getElementById('spotCaption').textContent,
  captionHtml: document.getElementById('spotCaption').innerHTML,
  area: document.getElementById('spotArea').textContent,
  injected: document.querySelectorAll('#spotCaption b').length,
  bubble: Boolean(document.querySelector('.pin__bubble')),
}));
check('unicode caption round-trips', escaped.caption === tricky, escaped.caption);
check('caption is rendered as text, not HTML', escaped.injected === 0 && escaped.captionHtml.includes('&lt;b&gt;'), escaped.captionHtml.slice(0, 60));
check('area at the back cave', escaped.area === 'Back Cave', escaped.area);
check('irn bru pin draws a marker', escaped.bubble, String(escaped.bubble));

/* the one primary action shares, or copies where there is no share sheet */
const copied = await page.evaluate(() => {
  const button = document.getElementById('shareBtn');
  const label = button.textContent.trim();
  return label === 'Share' || label === 'Copy link' ? 'found' : `missing (${label})`;
});
check('share/copy button present', copied === 'found', copied);

/* unknown colour is ignored, coordinate is clamped */
await page.goto(`${url}#pins=99999,-200,chartreuse`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
const weird = await page.evaluate(() => ({
  transform: document.querySelector('.pin').style.cssText,
  title: document.getElementById('spotTitle').textContent,
  x: document.querySelector('.pin').style.left,
  y: document.querySelector('.pin').style.top,
}));
check('out-of-range coordinate is clamped', weird.x === '100%' && weird.y === '0%', `${weird.x} ${weird.y}`);
check('unknown colour falls back to off-piste', weird.title === 'Off-piste', weird.title);

/* remove takes two clicks and clears the board */
await page.goto(`${url}#pins=5109,4714,murple,,Hello`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await page.click('#removeBtn');
const armed = await page.evaluate(() => document.getElementById('removeBtn').textContent);
check('remove arms before deleting', armed === 'Remove?', armed);
await page.click('#removeBtn');
await idle();
const cleared = await page.evaluate(() => ({
  hash: location.hash,
  pin: document.querySelectorAll('.pin').length,
  prompt: !document.getElementById('dropBtn').hidden,
  card: document.getElementById('card').hidden,
  title: document.title,
}));
check('remove clears the hash when the last pin goes', cleared.hash === '', JSON.stringify(cleared.hash));
check('remove removes the pin', cleared.pin === 0 && cleared.prompt);
check('remove hides the card', cleared.card);
check('empty board resets the title', cleared.title === 'Pinboard — The Climbing Works', cleared.title);

/* share falls back to copy on desktop */
await page.goto(`${url}#pins=5109,4714,murple,,`, { waitUntil: 'load' });
await page.evaluate(() => { navigator.share = undefined; });
await page.click('#shareBtn');
await page.waitForFunction(() => /copied|couldn't/i.test(document.getElementById('toast').textContent), { timeout: 5000 });
check('share button gives feedback', /copied|couldn't/i.test(await page.evaluate(() => document.getElementById('toast').textContent)));

/* a range of viewports keeps the pin on screen and the page unscrollable */
for (const [w, h, name] of [[1920, 1080, '1920'], [1280, 720, '1280'], [1024, 800, '1024'], [820, 1180, 'tablet']]) {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  await page.goto(`${url}#pins=5109,4714,murple,,Nice+crimp`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  /* Let the window resize's 120ms relayout debounce run before measuring. */
  await new Promise((r) => setTimeout(r, 150));
  const fit = await page.evaluate(() => {
    const dot = document.querySelector('.pin__dot').getBoundingClientRect();
    const card = document.getElementById('card').getBoundingClientRect();
    const tools = document.querySelector('.map-tools').getBoundingClientRect();
    const viewport = document.getElementById('viewport').getBoundingClientRect();
    const overlap = !(tools.left > dot.right || tools.right < dot.left || tools.top > dot.bottom || tools.bottom < dot.top);
    const cardOverlap = !(card.left > dot.right || card.right < dot.left || card.top > dot.bottom || card.bottom < dot.top);
    return {
      dotOnScreen: dot.left >= 0 && dot.top >= 0 && dot.right <= innerWidth && dot.bottom <= innerHeight,
      mapFills: Math.round(viewport.width) === innerWidth && Math.round(viewport.height) === innerHeight,
      cardOverlap,
      mapOverlap: overlap,
      scroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight, innerWidth, innerHeight],
    };
  });
  check(`${name} → pin on screen`, fit.dotOnScreen, JSON.stringify(fit.scroll));
  check(`${name} → map fills the window`, fit.mapFills);
  check(`${name} → card does not cover the pin`, !fit.cardOverlap);
  check(`${name} → nothing overflows`, fit.scroll[0] <= fit.scroll[2] && fit.scroll[1] <= fit.scroll[3], fit.scroll.join('×'));
  check(`${name} → tools do not cover the pin`, !fit.mapOverlap);
}

/* desktop composer screenshot */
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
/* A bare URL resumes the last collection, so clear it to get an empty board:
   a tap only opens the composer when there is nothing on the plan. */
await page.evaluate(() => {
  localStorage.removeItem('pinboard.collections.v1');
  localStorage.removeItem('pinboard.saved.v1');
});
await page.goto(url, { waitUntil: 'load' });
const box = await page.evaluate(() => {
  const r = document.getElementById('stage').getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
});
await page.mouse.click(box.x + box.w * 0.55, box.y + box.h * 0.18);
await page.waitForSelector('#composer[open]');
await page.click('#colourChip');
await page.click('[data-colour="wasp"]');
await page.type('#caption', 'New set on the comp wall — 24 on the left arête');
await idle();
await shot('composer.png');

/* stepping between pins from the card, and undo after removing one */
const navBoard = [
  '5109,4714,murple,24,First',
  '3100,6200,green,7,Second',
  '7000,7000,wasp,,Third',
].join(';');
await page.goto(`${url}#pins=${navBoard}`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await idle();
const navStart = await page.evaluate(() => ({
  shown: !document.getElementById('nextPin').hidden,
  pos: document.getElementById('pinPos').textContent,
  title: document.getElementById('spotTitle').textContent,
}));
check('pin nav shows the position', navStart.shown && navStart.pos === '1 / 3', JSON.stringify(navStart));

await page.click('#nextPin');
await idle();
const navNext = await page.evaluate(() => ({
  pos: document.getElementById('pinPos').textContent,
  title: document.getElementById('spotTitle').textContent,
}));
check('next steps to the second pin', navNext.pos === '2 / 3' && navNext.title === 'Green 7', JSON.stringify(navNext));

await page.click('#prevPin');
await idle();
const navPrev = await page.evaluate(() => document.getElementById('pinPos').textContent);
check('previous steps back', navPrev === '1 / 3', navPrev);

/* Each marker remembers its spot: selecting a different pin, or adding one,
   must not shuffle the markers that are already settled. */
const readSpots = () => page.evaluate(() => [...document.querySelectorAll('.pin')].map((pin) => {
  const bubble = pin.querySelector('.pin__bubble');
  const stem = pin.querySelector('.pin__stem');
  return {
    left: bubble.style.left,
    top: bubble.style.top,
    stemHeight: stem.style.height,
    stemTransform: stem.style.transform,
  };
}));

await page.goto(`${url}#pins=${navBoard}`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await settle();
const spotsBefore = await readSpots();
await page.click('#nextPin');
const spotsImmediately = await readSpots();
await idle();
const spotsAfter = await readSpots();
check('selection reapplies the marker spots without a reset',
  JSON.stringify(spotsBefore) === JSON.stringify(spotsImmediately),
  JSON.stringify(spotsBefore));
check('selection leaves every marker in place',
  JSON.stringify(spotsBefore) === JSON.stringify(spotsAfter),
  JSON.stringify(spotsAfter));

await page.goto(`${url}#pins=${navBoard}`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await settle();
const beforeAdd = await readSpots();
await page.click('#addBtn');
await idle();
const newSpot = await page.evaluate(() => {
  const r = document.getElementById('viewport').getBoundingClientRect();
  return { x: r.left + r.width * 0.62, y: r.top + r.height * 0.32 };
});
await page.mouse.click(newSpot.x, newSpot.y);
await page.waitForSelector('#composer[open]');
await page.type('#caption', 'A new spot');
await page.click('#savePin');
await settle();
const afterAdd = await page.evaluate(() => [...document.querySelectorAll('.pin')].slice(0, 3).map((pin) => {
  const bubble = pin.querySelector('.pin__bubble');
  const stem = pin.querySelector('.pin__stem');
  return {
    left: bubble.style.left,
    top: bubble.style.top,
    stemHeight: stem.style.height,
    stemTransform: stem.style.transform,
  };
}));
check('adding a pin leaves the existing markers in place',
  JSON.stringify(beforeAdd) === JSON.stringify(afterAdd),
  JSON.stringify({ beforeAdd, afterAdd }));
check('a fourth pin is placed', await page.evaluate(() => document.querySelectorAll('.pin').length) === 4);
check('multi-pin boards offer tidy', await page.evaluate(() => !document.getElementById('tidyBtn').hidden));

/* markers are positioned before the first paint, not deferred */
await page.goto(`${url}#pins=${navBoard}`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
const atFirstPaint = await readSpots();
check('markers are placed before the first paint',
  atFirstPaint.length === 3 && atFirstPaint.every((spot) => spot.left && spot.top),
  JSON.stringify(atFirstPaint));

/* back to the three-pin board for the undo checks */
await page.goto(`${url}#pins=${navBoard}`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await settle();

await page.click('#removeBtn');
await page.click('#removeBtn');
await idle();
const afterRemove = await page.evaluate(() => document.querySelectorAll('.pin').length);
await page.click('#toastAction');
await idle();
const afterUndo = await page.evaluate(() => ({
  pins: document.querySelectorAll('.pin').length,
  toast: document.getElementById('toast').textContent,
}));
check('removing a pin offers undo', afterRemove === 2, String(afterRemove));
check('undo restores the removed pin',
  afterUndo.pins === 3 && /(undid|restored)/i.test(afterUndo.toast), JSON.stringify(afterUndo));

check('no errors in edge runs', errors.length === 0, errors.join(' | '));

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
await page.close();
await closeBrowser(session);
process.exit(failed.length ? 1 : 0);
