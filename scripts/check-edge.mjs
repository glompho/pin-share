import { createHarness } from './checks/harness.mjs';

const h = await createHarness();
const { page, url, errors, begin, check, idle, shot, settle } = h;
const cardAction = (id) => h.cardAction(page, id);

await begin({ snap: true });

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
check(
  'caption is rendered as text, not HTML',
  escaped.injected === 0 && escaped.captionHtml.includes('&lt;b&gt;'),
  escaped.captionHtml.slice(0, 60),
);
check('area at the back cave', escaped.area === 'Back Cave', escaped.area);
check('irn bru pin draws a marker', escaped.bubble, String(escaped.bubble));

/* the pin card no longer carries a share or copy button */
const cardShareGone = await page.evaluate(() => ({
  share: Boolean(document.getElementById('shareBtn')),
  copy: Boolean(document.getElementById('copyBtn')),
}));
check(
  'pin card has no share or copy button',
  !cardShareGone.share && !cardShareGone.copy,
  JSON.stringify(cardShareGone),
);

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

/* deleting takes two clicks and clears the collection */
await page.goto(`${url}#pins=5109,4714,murple,,Hello`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await cardAction('deleteBtn');
const armed = await page.evaluate(() => document.getElementById('deleteBtn').textContent);
check('delete arms before deleting', armed === 'Delete?', armed);
await cardAction('deleteBtn');
await idle();
const cleared = await page.evaluate(() => ({
  hash: location.hash,
  pin: document.querySelectorAll('.pin').length,
  prompt: !document.getElementById('dropBtn').hidden,
  card: document.getElementById('card').hidden,
  title: document.title,
}));
check('delete clears the hash when the last pin goes', cleared.hash === '', JSON.stringify(cleared.hash));
check('delete deletes the pin', cleared.pin === 0 && cleared.prompt);
check('delete hides the card', cleared.card);
check('empty board resets the title', cleared.title === 'Works Pins — The Climbing Works', cleared.title);

/* a range of viewports keeps the pin on screen and the page unscrollable */
for (const [w, h, name] of [
  [1920, 1080, '1920'],
  [1280, 720, '1280'],
  [1024, 800, '1024'],
  [820, 1180, 'tablet'],
]) {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  await page.goto(`${url}#pins=5109,4714,murple,,Nice+crimp`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  /* Wait for the resize relayout to fit the stage to the current viewport
     before measuring. */
  await page.waitForFunction(() => {
    const stage = document.getElementById('stage');
    const viewport = document.getElementById('viewport');
    const svg = document.querySelector('#plan svg');
    const box = svg
      ?.getAttribute('viewBox')
      ?.trim()
      .split(/[\s,]+/)
      .map(Number);
    if (!box || box.length < 4) return false;
    const [, , mapW, mapH] = box;
    const mobile = window.matchMedia('(max-width: 920px)').matches;
    const vw = viewport.clientWidth;
    const vh = viewport.clientHeight;
    let top = 24;
    let right = 24;
    let left = 24;
    let bottom = 24;
    if (mobile) {
      top = 14;
      right = 12;
      left = 12;
      const height = (id) => {
        const el = document.getElementById(id);
        return el && !el.hidden ? el.offsetHeight : 0;
      };
      const chip = height('cardShow');
      const chrome = Math.max(height('card'), height('boardNote'), height('pickbar'), chip ? chip + 12 : 0);
      bottom = chrome + 22;
    }
    const k = Math.min(Math.max(140, vw - left - right) / mapW, Math.max(160, vh - top - bottom) / mapH);
    return (
      Math.abs(Number.parseFloat(stage.style.width) - mapW * k) < 0.5 &&
      Math.abs(Number.parseFloat(stage.style.height) - mapH * k) < 0.5
    );
  });
  const fit = await page.evaluate(() => {
    const dot = document.querySelector('.pin__dot').getBoundingClientRect();
    const card = document.getElementById('card').getBoundingClientRect();
    const tools = document.querySelector('.map-tools').getBoundingClientRect();
    const viewport = document.getElementById('viewport').getBoundingClientRect();
    const overlap = !(
      tools.left > dot.right ||
      tools.right < dot.left ||
      tools.top > dot.bottom ||
      tools.bottom < dot.top
    );
    const cardOverlap = !(
      card.left > dot.right ||
      card.right < dot.left ||
      card.top > dot.bottom ||
      card.bottom < dot.top
    );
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
  check(
    `${name} → nothing overflows`,
    fit.scroll[0] <= fit.scroll[2] && fit.scroll[1] <= fit.scroll[3],
    fit.scroll.join('×'),
  );
  check(`${name} → tools do not cover the pin`, !fit.mapOverlap);
}

/* The toast moves clear of the desktop card on narrower windows, wraps long
   messages, and only returns to the bottom when there is room beside the card. */
const longToast =
  'Pin updated — another tab changed “A collection name that runs long”, so this goes to “A collection name that runs long copy”';
for (const [w, h, side] of [
  [921, 800, 'top'],
  [1024, 800, 'top'],
  [1200, 800, 'top'],
  [1280, 720, 'bottom'],
]) {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  await page.goto(`${url}#pins=5109,4714,murple,,Nice+crimp`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  const toastPlace = await page.evaluate((text) => {
    const toast = document.getElementById('toast');
    document.getElementById('toastText').textContent = text;
    toast.classList.add('is-on');
    const rect = toast.getBoundingClientRect();
    const rectOf = (selector) => document.querySelector(selector).getBoundingClientRect();
    const overlap = (a, b) => !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
    return {
      top: Math.round(rect.top),
      bottom: Math.round(rect.bottom),
      left: Math.round(rect.left),
      right: Math.round(rect.right),
      width: Math.round(rect.width),
      vw: window.innerWidth,
      vh: window.innerHeight,
      clearsCard: !overlap(rect, rectOf('#card')),
      clearsTools: !overlap(rect, rectOf('.map-tools')),
      clearsZoom: !overlap(rect, rectOf('.zoom')),
    };
  }, longToast);
  const onTop = toastPlace.top < toastPlace.vh / 2;
  check(
    `toast at ${w}px sits at the ${side} and clears the chrome`,
    (side === 'top' ? onTop : !onTop) &&
      toastPlace.left >= 0 &&
      toastPlace.right <= toastPlace.vw &&
      toastPlace.width <= 520 &&
      toastPlace.clearsCard &&
      toastPlace.clearsTools &&
      toastPlace.clearsZoom,
    JSON.stringify(toastPlace),
  );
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
const navBoard = ['5109,4714,murple,24,First', '3100,6200,green,7,Second', '7000,7000,wasp,,Third'].join(';');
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
const readSpots = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('.pin')].map((pin) => {
      const bubble = pin.querySelector('.pin__bubble');
      const stem = pin.querySelector('.pin__stem');
      return {
        left: bubble.style.left,
        top: bubble.style.top,
        stemHeight: stem.style.height,
        stemTransform: stem.style.transform,
      };
    }),
  );

await page.goto(`${url}#pins=${navBoard}`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await settle();
const spotsBefore = await readSpots();
await page.click('#nextPin');
const spotsImmediately = await readSpots();
await idle();
const spotsAfter = await readSpots();
check(
  'selection reapplies the marker spots without a reset',
  JSON.stringify(spotsBefore) === JSON.stringify(spotsImmediately),
  JSON.stringify(spotsBefore),
);
check(
  'selection leaves every marker in place',
  JSON.stringify(spotsBefore) === JSON.stringify(spotsAfter),
  JSON.stringify(spotsAfter),
);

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
const afterAdd = await page.evaluate(() =>
  [...document.querySelectorAll('.pin')].slice(0, 3).map((pin) => {
    const bubble = pin.querySelector('.pin__bubble');
    const stem = pin.querySelector('.pin__stem');
    return {
      left: bubble.style.left,
      top: bubble.style.top,
      stemHeight: stem.style.height,
      stemTransform: stem.style.transform,
    };
  }),
);
check(
  'adding a pin leaves the existing markers in place',
  JSON.stringify(beforeAdd) === JSON.stringify(afterAdd),
  JSON.stringify({ beforeAdd, afterAdd }),
);
check('a fourth pin is placed', (await page.evaluate(() => document.querySelectorAll('.pin').length)) === 4);
check('multi-pin boards offer tidy', await page.evaluate(() => !document.getElementById('tidyBtn').hidden));

/* markers are positioned before the first paint, not deferred */
await page.goto(`${url}#pins=${navBoard}`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
const atFirstPaint = await readSpots();
check(
  'markers are placed before the first paint',
  atFirstPaint.length === 3 && atFirstPaint.every((spot) => spot.left && spot.top),
  JSON.stringify(atFirstPaint),
);

/* back to the three-pin board for the undo checks */
await page.goto(`${url}#pins=${navBoard}`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await settle();

await cardAction('deleteBtn');
await cardAction('deleteBtn');
await idle();
const afterRemove = await page.evaluate(() => document.querySelectorAll('.pin').length);
await page.click('#toastAction');
await idle();
const afterUndo = await page.evaluate(() => ({
  pins: document.querySelectorAll('.pin').length,
  toast: document.getElementById('toast').textContent,
}));
check('deleting a pin offers undo', afterRemove === 2, String(afterRemove));
check(
  'undo restores the deleted pin',
  afterUndo.pins === 3 && /(undid|restored)/i.test(afterUndo.toast),
  JSON.stringify(afterUndo),
);

check('no errors in edge runs', errors.length === 0, errors.join(' | '));

process.exit((await h.finish()) ? 1 : 0);
