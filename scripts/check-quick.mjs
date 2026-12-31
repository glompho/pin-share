/* A short browser smoke suite for the inner development loop. It covers the
   paths that break most often, without the full regression matrix; `npm run
   verify` remains the gate before pushing. */
import { createHarness } from './checks/harness.mjs';

const h = await createHarness();
const { page, url, errors, requests, begin, check, idle, nonFileRequests } = h;

await begin({ snap: false });

/* Opened from disk the page must stay one file: no manifest, touch icon or
   service worker may be requested until the same build is served over HTTP. */
const fileShell = await page.evaluate(() => ({
  manifest: Boolean(document.querySelector('link[rel="manifest"]')),
  touch: Boolean(document.querySelector('link[rel="apple-touch-icon"]')),
  controller: 'serviceWorker' in navigator ? Boolean(navigator.serviceWorker.controller) : false,
}));
check(
  'file:// creates no manifest, touch icon or service worker',
  !fileShell.manifest &&
    !fileShell.touch &&
    !fileShell.controller &&
    !requests.some((link) => /(?:sw\.js|manifest\.webmanifest|\/icons\/)/.test(link)),
  JSON.stringify(fileShell),
);

/* A shared link opens on its pin. */
await page.goto(`${url}#u=3xx,3my,o,Smoke`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
const opened = await page.evaluate(() => ({
  title: document.getElementById('spotTitle').textContent,
  pins: document.querySelectorAll('.pin').length,
  card: !document.getElementById('card').hidden,
  marker: Boolean(document.querySelector('.pin__bubble')),
  copyGone: !document.getElementById('copyBtn'),
  locateGone: !document.getElementById('locateBtn'),
  shareGone: !document.getElementById('shareBtn'),
  menuBtn: Boolean(document.getElementById('cardMenuBtn')),
  footerGone: !document.querySelector('.card__actions'),
}));
check(
  'shared link opens on its pin with actions in the header menu',
  opened.title === 'Murple 24' &&
    opened.pins === 1 &&
    opened.card &&
    opened.marker &&
    opened.copyGone &&
    opened.locateGone &&
    opened.shareGone &&
    opened.menuBtn &&
    opened.footerGone,
  JSON.stringify(opened),
);

/* Fitting the plan leaves the tool rail on the bottom edge. */
await page.click('#zoomFit');
await idle();
const fitted = await page.evaluate(() => {
  const saved = document.getElementById('savedBtn').getBoundingClientRect();
  return {
    scale: document.getElementById('stage').style.transform,
    savedGap: Math.round(window.innerHeight - saved.bottom),
  };
});
check(
  'fit view seats the rail on the bottom edge',
  /scale\(1\)/.test(fitted.scale) && fitted.savedGap === 18,
  JSON.stringify(fitted),
);

/* An empty board uses the note-first composer and round-trips the result. */
await page.evaluate(() => {
  localStorage.removeItem('pinboard.collections.v1');
  localStorage.removeItem('pinboard.saved.v1');
});
await page.goto(url, { waitUntil: 'load' });
await page.waitForSelector('#dropBtn');
const at = await page.evaluate(() => {
  const r = document.getElementById('stage').getBoundingClientRect();
  return { x: r.x + r.width * 0.45, y: r.y + r.height * 0.5 };
});
await page.mouse.click(at.x, at.y);
await page.waitForSelector('#composer[open]');
const noteFirst = await page.evaluate(() => ({
  first: document.getElementById('pinForm').querySelector('textarea, input')?.id,
  colourHidden: document.getElementById('colourPicker').hidden,
  numberInline: Boolean(document.getElementById('number')?.closest('#numberChip')),
  numberBox: Boolean(document.querySelector('.meta-pop--number')),
}));
check(
  'the composer starts with the note and an inline number field',
  noteFirst.first === 'caption' && noteFirst.colourHidden && noteFirst.numberInline && !noteFirst.numberBox,
  JSON.stringify(noteFirst),
);
await page.type('#caption', 'Irn Bru 24 smoke crimp');
await idle();
const detected = await page.evaluate(() => ({
  colour: document.getElementById('colourChipText').textContent,
  number: document.getElementById('number').value,
  selected: document.querySelector('.colour.is-selected')?.dataset.colour,
}));
check(
  'the note fills the circuit and number chips',
  detected.colour === 'Irn Bru' && detected.number === '24' && detected.selected === 'irn-bru',
  JSON.stringify(detected),
);
await page.evaluate(() => {
  window.__copied = null;
  Object.defineProperty(navigator, 'clipboard', {
    value: {
      writeText: async (text) => {
        window.__copied = text;
      },
    },
    configurable: true,
  });
});
await page.click('#savePin');
await idle();
const savedPin = await page.evaluate(() => ({
  hash: location.hash,
  pins: document.querySelectorAll('.pin').length,
  selected: document.querySelectorAll('.pin.is-selected').length,
  cardHidden: document.getElementById('card').hidden,
  open: document.getElementById('composer').open,
  copied: window.__copied,
}));
await page.evaluate(() => {
  delete navigator.clipboard;
});
check(
  'saving records the pin, closes the composer and leaves the new pin unselected',
  !savedPin.open &&
    savedPin.pins === 1 &&
    savedPin.selected === 0 &&
    savedPin.cardHidden &&
    /^#i=[0-9a-z]+,[0-9a-z]+,o,/.test(savedPin.hash) &&
    savedPin.copied === null,
  JSON.stringify(savedPin),
);
await page.reload({ waitUntil: 'load' });
await page.waitForSelector('.pin');
await idle();
check(
  'the saved link reopens with the pin intact',
  await page.evaluate(() => document.getElementById('spotTitle').textContent === 'Irn Bru 24'),
);

/* Collections: name prompt, inline actions and one export. */
await page.click('#savedBtn');
await page.waitForSelector('#collections[open]');
await page.click('#newCollectionBtn');
await idle();
const prompt = await page.evaluate(() => ({
  shown: !document.getElementById('newCollectionForm').hidden,
  focused: document.activeElement === document.getElementById('newCollectionName'),
  value: document.getElementById('newCollectionName').value,
}));
check(
  'New collection asks for a name first',
  prompt.shown && prompt.focused && prompt.value === 'New collection',
  JSON.stringify(prompt),
);
await page.click('#newCollectionName', { count: 3 });
await page.type('#newCollectionName', 'Smoke board');
await page.keyboard.press('Enter');
await idle();
const created = await page.evaluate(() => {
  const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
  const current = store?.items.find((entry) => entry.id === store.current);
  return { name: current?.name, pins: document.querySelectorAll('.pin').length };
});
check(
  'the new collection gets its name and opens empty',
  created.name === 'Smoke board' && created.pins === 0,
  JSON.stringify(created),
);

await page.click('#savedBtn');
await page.waitForSelector('#collections[open]');
await idle();
const sheet = await page.evaluate(() => {
  const row = document.querySelector('.collec.is-current');
  const inline = row.querySelector('.collec__inline');
  return {
    inlineShown: Boolean(inline) && getComputedStyle(inline).display !== 'none',
    actions: inline ? [...inline.querySelectorAll('.collec__act')].map((b) => b.textContent.trim()) : [],
    files: [...document.querySelectorAll('.collections__files button')].map((b) => b.textContent.trim()),
    startAgainGone: !document.getElementById('startAgainBtn'),
    heading: document.getElementById('collectionsTitle').textContent,
    savedAria: document.getElementById('savedBtn').getAttribute('aria-label'),
  };
});
check(
  'the row shows Share, Rename and Delete when there is room',
  sheet.inlineShown && sheet.actions.join('|') === 'Share|Rename|Delete',
  JSON.stringify(sheet),
);
check(
  'the sheet is Share & save with one full export and no Start again',
  sheet.heading === 'Share & save' &&
    /share or manage/i.test(sheet.savedAria) &&
    sheet.files.join('|') === 'Import…|Export everything' &&
    sheet.startAgainGone,
  JSON.stringify(sheet),
);

await page.click('.collec.is-current .collec__inline .collec__rename-act');
await idle();
await page.click('.collec__rename', { count: 3 });
await page.type('.collec__rename', 'Smoke renamed');
await page.keyboard.press('Enter');
await idle();
const renamed = await page.evaluate(() =>
  JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null').items.map((entry) => entry.name),
);
check('inline rename keeps the new name', renamed.includes('Smoke renamed'), JSON.stringify(renamed));
await page.keyboard.press('Escape');
await idle();

/* A phone keeps the card docked and the tools on one line. */
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.goto(`${url}#u=3xx,3my,o,Smoke+phone`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await idle();
const mobile = await page.evaluate(() => {
  const card = document.getElementById('card').getBoundingClientRect();
  const tools = document.querySelector('.map-tools').getBoundingClientRect();
  return {
    cardBottom: Math.round(card.bottom),
    viewportH: window.innerHeight,
    toolsHeight: Math.round(tools.height),
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
  };
});
check(
  'mobile keeps the card docked and the tools on one line',
  mobile.cardBottom >= mobile.viewportH - 12 && mobile.toolsHeight <= 44 && mobile.scrollW <= mobile.innerW + 1,
  JSON.stringify(mobile),
);

check('no external requests', nonFileRequests().length === 0, nonFileRequests().join(', '));
check('no console errors', errors.length === 0, errors.join(' | '));

process.exit((await h.finish()) ? 1 : 0);
