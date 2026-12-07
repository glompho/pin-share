import puppeteer from '../tools/chrome/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:9222', defaultViewport: null });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });

const errors = [];
const requests = [];
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
page.on('pageerror', (err) => errors.push(String(err)));
page.on('request', (req) => requests.push(req.url()));

const url = new URL('index.html', import.meta.url).href;

// Start from a clean slate: the labels preference and remembered name survive runs.
await page.goto(url, { waitUntil: 'load' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'load' });
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
};

/* 1 — a full shared link */
await page.goto(`${url}#p=5109,4714&c=murple&t=Nice+crimp+by+the+ar%C3%AAtes&n=Chris`, { waitUntil: 'load' });
await page.waitForSelector('.pin');

const view = await page.evaluate(() => ({
  title: document.getElementById('spotTitle').textContent,
  area: document.getElementById('spotArea').textContent,
  caption: document.getElementById('spotCaption').textContent,
  by: document.getElementById('spotBy').textContent,
  cardHidden: document.getElementById('card').hidden,
  promptHidden: document.getElementById('dropBtn').hidden,
  docTitle: document.title,
  pinLabel: document.querySelector('.pin__label')?.textContent,
  pinCount: document.querySelectorAll('.pin').length,
  zoom: document.getElementById('stage').style.transform,
  pinScale: getComputedStyle(document.getElementById('stage')).getPropertyValue('--pin-scale'),
  font: getComputedStyle(document.querySelector('.card__title')).fontFamily,
}));
check('hash link → card shows the colour', view.title === 'Murple', view.title);
check('hash link → area detected', view.area === 'Barrel', view.area);
check('hash link → caption decoded', view.caption === 'Nice crimp by the arêtes', view.caption);
check('hash link → name shown', view.by === 'Left by Chris', view.by);
check('hash link → card shown, prompt hidden', !view.cardHidden && view.promptHidden);
check('hash link → document title', view.docTitle === 'Nice crimp by the arêtes — Pinboard', view.docTitle);
check('hash link → one pin marker', view.pinCount === 1, String(view.pinCount));
check('hash link → pin label', view.pinLabel === 'Murple · Barrel', view.pinLabel);
check('hash link → opens zoomed on the spot', /scale\(1\.45\)/.test(view.zoom), view.zoom);
check('heading font is Excalifont', view.font.includes('Excalifont'), view.font);

await new Promise((r) => setTimeout(r, 400));
await page.screenshot({ path: 'pin-share/docs/desktop.png' });

await page.click('#zoomFit');
await new Promise((r) => setTimeout(r, 700));
const fittedDesktop = await page.evaluate(() => document.getElementById('stage').style.transform);
check('fit button shows the whole plan', /scale\(1\)/.test(fittedDesktop), fittedDesktop);

await page.click('#zoomIn');
await new Promise((r) => setTimeout(r, 700));
const zoomed = await page.evaluate(() => ({
  transform: document.getElementById('stage').style.transform,
  pinScale: getComputedStyle(document.getElementById('stage')).getPropertyValue('--pin-scale'),
}));
check('zoom button zooms the plan', /scale\(1\.5\)/.test(zoomed.transform), zoomed.transform);
check('pin keeps its size while zooming', Math.abs(Number(zoomed.pinScale) - 1 / 1.5) < 0.01, zoomed.pinScale);
await page.click('#zoomFit');
await new Promise((r) => setTimeout(r, 700));

/* 2 — labels toggle */
const labelsBefore = await page.evaluate(() => getComputedStyle(document.querySelector('.plan text')).opacity);
await page.click('#labelsBtn');
await new Promise((r) => setTimeout(r, 300));
const labelsAfter = await page.evaluate(() => ({
  opacity: getComputedStyle(document.querySelector('.plan text')).opacity,
  pressed: document.getElementById('labelsBtn').getAttribute('aria-pressed'),
}));
check('labels toggle hides the hand labels', labelsBefore === '1' && labelsAfter.opacity === '0', `${labelsBefore} → ${labelsAfter.opacity}`);
check('labels toggle updates aria-pressed', labelsAfter.pressed === 'false', labelsAfter.pressed);
await page.click('#labelsBtn');
await new Promise((r) => setTimeout(r, 300));

/* 3 — empty landing */
await page.goto(url, { waitUntil: 'load' });
const landing = await page.evaluate(() => ({
  prompt: !document.getElementById('dropBtn').hidden,
  card: document.getElementById('card').hidden,
  pin: document.querySelectorAll('.pin').length,
  title: document.title,
}));
check('no hash → prompt shown', landing.prompt && landing.card);
check('no hash → no pin', landing.pin === 0);
check('no hash → default title', landing.title === 'Pinboard — The Climbing Works', landing.title);
await page.screenshot({ path: 'pin-share/docs/landing.png' });

/* 3b — the card can be tucked away and brought back */
await page.goto(`${url}#p=5109,4714&c=murple&t=Nice+crimp&n=Chris`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await new Promise((r) => setTimeout(r, 350));
await page.click('#cardHide');
const hiddenCard = await page.evaluate(() => ({
  card: document.getElementById('card').hidden,
  show: !document.getElementById('cardShow').hidden,
  text: document.getElementById('cardShow').textContent.trim(),
  focus: document.activeElement.id,
}));
check('hide button tucks the card away', hiddenCard.card && hiddenCard.show, JSON.stringify(hiddenCard));
check('a details button is left behind', hiddenCard.text === 'Details', hiddenCard.text);
await page.click('#cardShow');
const restoredCard = await page.evaluate(() => ({
  card: !document.getElementById('card').hidden,
  show: document.getElementById('cardShow').hidden,
  focus: document.activeElement.id,
}));
check('details button brings the card back', restoredCard.card && restoredCard.show);
check('focus follows the toggle', hiddenCard.focus === 'cardShow' && restoredCard.focus === 'cardHide', `${hiddenCard.focus} → ${restoredCard.focus}`);

await page.goto(url, { waitUntil: 'load' });

/* 4 — tap the plan, compose, create a link */
const box = await page.evaluate(() => {
  const r = document.getElementById('stage').getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
});
const tapX = box.x + box.w * 0.31;
const tapY = box.y + box.h * 0.62;
await page.mouse.click(tapX, tapY);
await page.waitForSelector('#composer[open]');
const composer = await page.evaluate(() => ({
  open: document.getElementById('composer').open,
  title: document.getElementById('composerTitle').textContent,
  where: document.getElementById('composerWhere').textContent,
  draft: document.querySelectorAll('.pin--draft').length,
  colours: document.querySelectorAll('.colour').length,
}));
check('tap → composer opens', composer.open && composer.title === 'Drop a pin');
check('composer names the area', /near /.test(composer.where), composer.where);
check('composer previews a draft pin', composer.draft === 1);
check('composer lists 9 colours + off-piste', composer.colours === 10, String(composer.colours));

const swatches = await page.evaluate(() => ({
  order: [...document.querySelectorAll('.colour')].map((b) => b.querySelector('.colour__label').textContent),
  murple: getComputedStyle(document.querySelector('[data-colour="murple"] .colour__disc'))
    .getPropertyValue('--swatch-bg').replace(/\s+/g, ' ').trim(),
  origin: getComputedStyle(document.querySelector('[data-colour="wasp"] .colour__disc')).backgroundOrigin,
}));
check('colour order is blue → yellow with off-piste first',
  swatches.order.join(',') === 'Off-piste,Blue,Green,Purple,Red,Irn Bru,Mint,Wasp,Murple,Yellow',
  swatches.order.join(','));
check('murple is purple + mint',
  swatches.murple.includes('#7a4fa3') && swatches.murple.includes('#57b79a'),
  swatches.murple);
check('two-tone discs paint the full border box', swatches.origin === 'border-box', swatches.origin);

await page.click('[data-colour="green"]');
await page.type('#caption', 'The good crimp');
await page.evaluate(() => { document.getElementById('name').value = ''; });
await page.type('#name', 'Sam');
await page.click('#savePin');
await new Promise((r) => setTimeout(r, 350));

const created = await page.evaluate(() => {
  const hash = location.hash;
  const params = new URLSearchParams(hash.slice(1));
  const [x, y] = params.get('p').split(',').map(Number);
  const stage = document.getElementById('stage').getBoundingClientRect();
  const pin = document.querySelector('.pin');
  return {
    hash,
    x: x / 10000,
    y: y / 10000,
    colour: params.get('c'),
    caption: params.get('t'),
    name: params.get('n'),
    dialogOpen: document.getElementById('composer').open,
    spotTitle: document.getElementById('spotTitle').textContent,
    pinCount: document.querySelectorAll('.pin').length,
    draftCount: document.querySelectorAll('.pin--draft').length,
    toast: document.getElementById('toast').textContent,
  };
});
check('create → hash has the coordinate', Math.abs(created.x - (0.31 * (box.w / box.w))) >= 0 && created.x > 0.25 && created.x < 0.37, created.hash);
check('create → colour in hash', created.colour === 'green', String(created.colour));
check('create → caption in hash', created.caption === 'The good crimp', String(created.caption));
check('create → name in hash', created.name === 'Sam', String(created.name));
check('create → dialog closed', !created.dialogOpen);
check('create → panel updated', created.spotTitle === 'Green', created.spotTitle);
check('create → single pin, no draft', created.pinCount === 1 && created.draftCount === 0);
check('create → toast', /pinned/.test(created.toast), created.toast);
const generatedHash = created.hash;

/* 4b — a note naming a circuit picks the colour when none is chosen */
async function openComposerAt(fx, fy) {
  await page.goto(url, { waitUntil: 'load' });
  const at = await page.evaluate((rx, ry) => {
    const r = document.getElementById('stage').getBoundingClientRect();
    return { x: r.x + r.width * rx, y: r.y + r.height * ry };
  }, fx, fy);
  await page.mouse.click(at.x, at.y);
  await page.waitForSelector('#composer[open]');
}

await openComposerAt(0.45, 0.5);
const untouched = await page.evaluate(() => ({
  selected: document.querySelector('.colour.is-selected')?.dataset.colour,
  hint: document.getElementById('colourHint').hidden,
}));
check('composer starts on off-piste', untouched.selected === '' && untouched.hint);

await page.type('#caption', 'Irn Bru 24 with the hard side pull move');
await new Promise((r) => setTimeout(r, 120));
const detected = await page.evaluate(() => ({
  selected: document.querySelector('.colour.is-selected')?.dataset.colour,
  hint: document.getElementById('colourHint').hidden ? '' : document.getElementById('colourHint').textContent,
  number: document.getElementById('number').value,
  numberHint: document.getElementById('numberHint').hidden ? '' : document.getElementById('numberHint').textContent,
  draftNumber: document.querySelector('.pin--draft .pin__num')?.textContent || '',
}));
check('note names Irn Bru → swatch selected', detected.selected === 'irn-bru', String(detected.selected));
check('detection is explained', /Irn Bru/.test(detected.hint), detected.hint);
check('note supplies the first number', detected.number === '24', detected.number);
check('the number is explained', /note/.test(detected.numberHint), detected.numberHint);
check('the number shows on the draft pin', detected.draftNumber === '24', detected.draftNumber);

await page.click('#savePin');
await new Promise((r) => setTimeout(r, 350));
const detectedHash = await page.evaluate(() => location.hash);
check('detected colour travels in the link', /c=irn-bru/.test(detectedHash), detectedHash);
check('detected number travels in the link', /num=24\b/.test(detectedHash), detectedHash);
const numbered = await page.evaluate(() => ({
  title: document.getElementById('spotTitle').textContent,
  pinNumber: document.querySelector('.pin .pin__num')?.textContent || '',
  label: document.querySelector('.pin__label')?.textContent || '',
}));
check('number shows on the card', numbered.title === 'Irn Bru 24', numbered.title);
check('number shows on the pin and label',
  numbered.pinNumber === '24' && /Irn Bru 24 ·/.test(numbered.label),
  JSON.stringify(numbered));

await page.goto(`${url}${detectedHash}`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
const numberedRoundTrip = await page.evaluate(() => ({
  title: document.getElementById('spotTitle').textContent,
  pinNumber: document.querySelector('.pin .pin__num')?.textContent || '',
}));
check('number survives the round-trip',
  numberedRoundTrip.title === 'Irn Bru 24' && numberedRoundTrip.pinNumber === '24',
  JSON.stringify(numberedRoundTrip));

await openComposerAt(0.5, 0.55);
await page.click('[data-colour=""]');
await page.type('#caption', 'Blue 12');
const explicit = await page.evaluate(() => ({
  selected: document.querySelector('.colour.is-selected')?.dataset.colour,
  hint: document.getElementById('colourHint').hidden,
}));
check('an explicit off-piste is never overridden', explicit.selected === '' && explicit.hint);

await openComposerAt(0.55, 0.45);
await page.type('#caption', 'Blue 12');
await new Promise((r) => setTimeout(r, 120));
const pickedUp = await page.evaluate(() => document.querySelector('.colour.is-selected')?.dataset.colour);
await page.evaluate(() => {
  const field = document.getElementById('caption');
  field.value = '';
  field.dispatchEvent(new Event('input', { bubbles: true }));
});
const cleared = await page.evaluate(() => ({
  selected: document.querySelector('.colour.is-selected')?.dataset.colour,
  hint: document.getElementById('colourHint').hidden,
}));
check('typing a colour selects it', pickedUp === 'blue', String(pickedUp));
check('deleting the word returns to off-piste', cleared.selected === '' && cleared.hint);

/* 4c — a typed number is never overwritten by the note */
await openComposerAt(0.65, 0.5);
await page.click('#number');
await page.type('#number', '7');
await page.type('#caption', 'murple 24');
const manualNumber = await page.evaluate(() => ({
  number: document.getElementById('number').value,
  hint: document.getElementById('numberHint').hidden,
  colour: document.querySelector('.colour.is-selected')?.dataset.colour,
  draft: document.querySelector('.pin--draft .pin__num')?.textContent || '',
}));
check('a typed number wins over the note', manualNumber.number === '7' && manualNumber.draft === '7', JSON.stringify(manualNumber));
check('a typed number is not flagged as detected', manualNumber.hint);
check('the colour is still picked up', manualNumber.colour === 'murple', String(manualNumber.colour));

await page.evaluate(() => {
  const field = document.getElementById('caption');
  field.value = 'murple';
  field.dispatchEvent(new Event('input', { bubbles: true }));
});
const keptNumber = await page.evaluate(() => ({
  number: document.getElementById('number').value,
  caption: document.getElementById('caption').value,
}));
check('removing the digits leaves the typed number', keptNumber.number === '7', JSON.stringify(keptNumber));
await page.click('#savePin');
await new Promise((r) => setTimeout(r, 350));
const manualHash = await page.evaluate(() => location.hash);
check('typed number travels in the link', /num=7\b/.test(manualHash) && /c=murple/.test(manualHash), manualHash);

/* 5 — that link reopens the same pin */
await page.goto(`${url}${generatedHash}`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
const reopened = await page.evaluate(() => ({
  title: document.getElementById('spotTitle').textContent,
  caption: document.getElementById('spotCaption').textContent,
  by: document.getElementById('spotBy').textContent,
  area: document.getElementById('spotArea').textContent,
}));
check('round-trip → colour', reopened.title === 'Green', reopened.title);
check('round-trip → caption', reopened.caption === 'The good crimp', reopened.caption);
check('round-trip → name', reopened.by === 'Left by Sam', reopened.by);

/* 5b — edit a pin: move it and change the note */
await page.click('#editBtn');
const picking = await page.evaluate(() => ({
  visible: !document.getElementById('pickbar').hidden,
  text: document.getElementById('pickText').textContent,
}));
check('edit → picking prompt', picking.visible && /new spot/.test(picking.text), picking.text);

const spot = await page.evaluate(() => {
  const vp = document.getElementById('viewport').getBoundingClientRect();
  const x = vp.left + vp.width * 0.6;
  const y = vp.top + vp.height * 0.35;
  const stage = document.getElementById('stage').getBoundingClientRect();
  return { x, y, nx: (x - stage.left) / stage.width, ny: (y - stage.top) / stage.height };
});
await page.mouse.click(spot.x, spot.y);
await page.waitForSelector('#composer[open]');
await new Promise((r) => setTimeout(r, 500));
const edit = await page.evaluate(() => ({
  title: document.getElementById('composerTitle').textContent,
  caption: document.getElementById('caption').value,
  name: document.getElementById('name').value,
  selected: document.querySelector('.colour.is-selected')?.dataset.colour,
  button: document.getElementById('savePin').textContent,
}));
check('edit → composer prefilled', edit.title === 'Edit pin' && edit.caption === 'The good crimp' && edit.name === 'Sam');
check('edit → colour preselected', edit.selected === 'green', String(edit.selected));
check('edit → button says update', edit.button === 'Update link', edit.button);

await page.evaluate(() => { document.getElementById('caption').value = 'Moved to the good hold'; });
await page.click('#savePin');
await new Promise((r) => setTimeout(r, 350));
const moved = await page.evaluate(() => {
  const params = new URLSearchParams(location.hash.slice(1));
  const [x, y] = params.get('p').split(',').map(Number);
  return {
    hash: location.hash,
    x: x / 10000,
    y: y / 10000,
    caption: document.getElementById('spotCaption').textContent,
    pickbar: !document.getElementById('pickbar').hidden,
  };
});
check('edit → new coordinate in the hash',
  Math.abs(moved.x - spot.nx) < 0.01 && Math.abs(moved.y - spot.ny) < 0.01,
  `${moved.hash} vs ${spot.nx.toFixed(3)},${spot.ny.toFixed(3)}`);
check('edit → caption updated', moved.caption === 'Moved to the good hold', moved.caption);
check('edit → picking mode ends', !moved.pickbar);

/* 5c — keyboard path */
await page.goto(url, { waitUntil: 'load' });
await page.focus('#viewport');
await page.keyboard.press('Enter');
await page.waitForSelector('#composer[open]');
const kb = await page.evaluate(() => ({
  open: document.getElementById('composer').open,
  title: document.getElementById('composerTitle').textContent,
}));
check('keyboard → Enter on the map opens the composer', kb.open && kb.title === 'Drop a pin');
await page.keyboard.press('Escape');
await new Promise((r) => setTimeout(r, 250));
const kbClosed = await page.evaluate(() => ({
  open: document.getElementById('composer').open,
  draft: document.querySelectorAll('.pin--draft').length,
}));
check('keyboard → Escape closes and clears the draft', !kbClosed.open && kbClosed.draft === 0);

/* 6 — coordinate-only link (no colour/note) */
await page.goto(`${url}#p=5600,700`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
const bare = await page.evaluate(() => ({
  title: document.getElementById('spotTitle').textContent,
  area: document.getElementById('spotArea').textContent,
  captionHidden: document.getElementById('spotCaption').hidden,
  byHidden: document.getElementById('spotBy').hidden,
  label: document.querySelector('.pin__label').textContent,
}));
check('bare coordinate → off-piste title', bare.title === 'Off-piste', bare.title);
check('bare coordinate → area', bare.area === 'Comp Wall', bare.area);
check('bare coordinate → no caption/name rows', bare.captionHidden && bare.byHidden);
check('bare coordinate → pin label says off-piste', bare.label === 'Off-piste · Comp Wall', bare.label);

/* 7 — network + console */
const nonFile = requests.filter((u) => !u.startsWith('file://') && !u.startsWith('data:'));
check('no external requests', nonFile.length === 0, nonFile.join(', '));
check('no console errors', errors.length === 0, errors.join(' | '));

/* 8 — mobile */
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.goto(`${url}#p=5109,4714&c=murple&t=Nice+crimp&n=Chris`, { waitUntil: 'load' });
await new Promise((r) => setTimeout(r, 300));
const mobile = await page.evaluate(() => {
  const card = document.getElementById('card').getBoundingClientRect();
  const dot = document.querySelector('.pin__dot').getBoundingClientRect();
  return {
    cardBottom: Math.round(card.bottom),
    cardTop: Math.round(card.top),
    viewportH: window.innerHeight,
    pinVisible: dot.top > 0 && dot.bottom < card.top,
    pinX: Math.round(dot.x),
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
  };
});
check('mobile → card docked to the bottom', mobile.cardBottom >= mobile.viewportH - 12, `${mobile.cardBottom}/${mobile.viewportH}`);
check('mobile → the pin is in the visible part of the plan', mobile.pinVisible, `pin x ${mobile.pinX}, card top ${mobile.cardTop}`);
check('mobile → no horizontal overflow', mobile.scrollW <= mobile.innerW + 1, `${mobile.scrollW}/${mobile.innerW}`);
await page.screenshot({ path: 'pin-share/docs/mobile.png' });

await page.click('#zoomFit');
await new Promise((r) => setTimeout(r, 750));
const fitted = await page.evaluate(() => {
  const card = document.getElementById('card').getBoundingClientRect();
  const stage = document.getElementById('stage').getBoundingClientRect();
  const tools = document.querySelector('.map-tools').getBoundingClientRect();
  return {
    fitsAboveSheet: stage.top >= -1 && stage.bottom <= card.top + 1,
    fitsAcross: stage.left >= -1 && stage.right <= window.innerWidth + 1,
    toolsAboveSheet: tools.bottom <= card.top + 1,
  };
});
check('mobile → fit view sits above the card', fitted.fitsAboveSheet, JSON.stringify(fitted));
check('mobile → fit view fits across the screen', fitted.fitsAcross);
check('mobile → map tools clear the card', fitted.toolsAboveSheet);

const fitBottom = await page.evaluate(() => Math.round(document.getElementById('stage').getBoundingClientRect().bottom));
await page.click('#cardHide');
await new Promise((r) => setTimeout(r, 500));
const freed = await page.evaluate(() => ({
  card: document.getElementById('card').hidden,
  show: !document.getElementById('cardShow').hidden,
  bottom: Math.round(document.getElementById('stage').getBoundingClientRect().bottom),
}));
check('mobile → hiding the card gives the plan more room', freed.card && freed.show && freed.bottom > fitBottom + 40, `${fitBottom} → ${freed.bottom}`);

await page.click('#cardShow');
await new Promise((r) => setTimeout(r, 500));
const backToFit = await page.evaluate(() => ({
  card: !document.getElementById('card').hidden,
  bottom: Math.round(document.getElementById('stage').getBoundingClientRect().bottom),
}));
check('mobile → details restores the card and the fit', backToFit.card && Math.abs(backToFit.bottom - fitBottom) <= 2, `${fitBottom} → ${backToFit.bottom}`);

/* 9 — mobile composer */
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.goto(url, { waitUntil: 'load' });
const mbox = await page.evaluate(() => {
  const r = document.getElementById('stage').getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
});
await page.touchscreen.tap(mbox.x + mbox.w * 0.5, mbox.y + mbox.h * 0.3);
await page.waitForSelector('#composer[open]');
await new Promise((r) => setTimeout(r, 700));
const stillOpen = await page.evaluate(() => document.getElementById('composer').open);
check('mobile tap → composer stays open', stillOpen);
await page.screenshot({ path: 'pin-share/docs/mobile-composer.png' });
const sheetPos = await page.evaluate(() => {
  const r = document.querySelector('#composer .sheet').getBoundingClientRect();
  return { bottom: Math.round(r.bottom), vh: window.innerHeight, width: Math.round(r.width) };
});
check('mobile composer → bottom sheet', Math.abs(sheetPos.bottom - sheetPos.vh) <= 2, `${sheetPos.bottom}/${sheetPos.vh}`);
check('mobile composer → full width', sheetPos.width === 390, String(sheetPos.width));

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) console.log(failed.map((f) => `  ✗ ${f.name} (${f.detail})`).join('\n'));

await page.close();
browser.disconnect();
process.exit(failed.length ? 1 : 0);
