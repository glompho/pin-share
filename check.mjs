import { fileURLToPath } from 'node:url';
import { openBrowser, closeBrowser } from './scripts/chrome.mjs';

const session = await openBrowser();
const browser = session.browser;
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });

const errors = [];
const requests = [];
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
page.on('pageerror', (err) => errors.push(String(err)));
page.on('request', (req) => requests.push(req.url()));

const url = new URL('index.html', import.meta.url).href;

/* Start a section with no saved collections, but leaving the display
   preferences alone: snapping is turned off once at the top of the suite and
   must stay off, or the placement checks land in the wrong place. */
const resetBoard = () => page.evaluate(() => {
  localStorage.removeItem('pinboard.collections.v1');
  localStorage.removeItem('pinboard.saved.v1');
  /* The card remembers being put away, so a section that hid it would leave it
     hidden for every section after; sections start with it open. */
  localStorage.removeItem('pinboard.card.v1');
});

/* Screenshots are opt-in (npm run docs) and resolve next to this file, not
   the working directory, so a test run never dirties the tree. */
const wantScreenshots = process.argv.includes('--screenshots');
const shot = async (name) => {
  if (!wantScreenshots) return;
  await page.evaluate(() => { document.getElementById('toast').style.visibility = 'hidden'; });
  await page.screenshot({ path: fileURLToPath(new URL(`docs/${name}`, import.meta.url)) });
  await page.evaluate(() => { document.getElementById('toast').style.visibility = ''; });
};

// Start from a clean slate: the labels preference and remembered name survive runs.
await page.goto(url, { waitUntil: 'load' });
await resetBoard();
// Snapping moves a tap onto a wall; the placement checks below assert exact
// coordinates, so they run with it off. Section 10 turns it back on.
await page.evaluate(() => localStorage.setItem('pinboard.snap.v1', '0'));
await page.reload({ waitUntil: 'load' });
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
};

/* Click Rename or Delete on a collection row: directly when it is shown on the
   row, otherwise through the ⋯ menu after opening it. */
const rowAction = async (target, rowSelector, actionClass) => {
  const where = await target.evaluate((sel, act) => {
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
  }, rowSelector, actionClass);
  if (where === 'open') await new Promise((r) => setTimeout(r, 120));
  if (where === 'menu' || where === 'open') {
    await target.click(`${rowSelector} .collec__menu .${actionClass}`);
  }
  return where;
};

/* 1 — a shared board link with one pin */
await page.goto(`${url}#pins=5109,4714,murple,24,Nice+crimp+by+the+ar%C3%AAtes`, { waitUntil: 'load' });
await page.waitForSelector('.pin');

const view = await page.evaluate(() => ({
  title: document.getElementById('spotTitle').textContent,
  area: document.getElementById('spotArea').textContent,
  caption: document.getElementById('spotCaption').textContent,
  cardHidden: document.getElementById('card').hidden,
  promptHidden: document.getElementById('dropBtn').hidden,
  docTitle: document.title,
  pinCount: document.querySelectorAll('.pin').length,
  bubble: Boolean(document.querySelector('.pin__bubble')),
  stem: Boolean(document.querySelector('.pin__stem')),
  pinNumber: document.querySelector('.pin__num')?.textContent,
  pinSelect: getComputedStyle(document.querySelector('.pin')).userSelect,
  zoom: document.getElementById('stage').style.transform,
  pinScale: getComputedStyle(document.getElementById('stage')).getPropertyValue('--pin-scale'),
  font: getComputedStyle(document.querySelector('.card__title')).fontFamily,
}));
check('link → card shows the colour and number', view.title === 'Murple 24', view.title);
check('link → area detected', view.area === 'Barrel', view.area);
check('link → caption decoded', view.caption === 'Nice crimp by the arêtes', view.caption);
check('link → card shown, prompt hidden', !view.cardHidden && view.promptHidden);
check('link → document title', view.docTitle === 'Nice crimp by the arêtes — Pinboard', view.docTitle);
check('link → one pin marker', view.pinCount === 1, String(view.pinCount));
check('link → pin draws a bubble and stem', view.bubble && view.stem);
check('pin numbers cannot be selected', view.pinSelect === 'none', view.pinSelect);
check('link → number on the pin', view.pinNumber === '24', view.pinNumber);
check('link → opens zoomed on the spot', /scale\(1\.45\)/.test(view.zoom), view.zoom);
check('heading font is Excalifont', view.font.includes('Excalifont'), view.font);

await page.click('#zoomFit');
await new Promise((r) => setTimeout(r, 700));
const fittedDesktop = await page.evaluate(() => {
  const zoom = getComputedStyle(document.querySelector('.zoom'));
  return {
    transform: document.getElementById('stage').style.transform,
    opacity: zoom.opacity,
    pointer: zoom.pointerEvents,
  };
});
check('fit button shows the whole plan', /scale\(1\)/.test(fittedDesktop.transform), fittedDesktop.transform);
check('zoom controls hide while the plan is at fit',
  fittedDesktop.opacity === '0' && fittedDesktop.pointer === 'none',
  JSON.stringify(fittedDesktop));

/* At fit the key path still zooms, which brings the controls back. */
await page.focus('#viewport');
await page.keyboard.press('+');
await new Promise((r) => setTimeout(r, 800));
const peeked = await page.evaluate(() => {
  const zoom = getComputedStyle(document.querySelector('.zoom'));
  return {
    transform: document.getElementById('stage').style.transform,
    opacity: zoom.opacity,
    pointer: zoom.pointerEvents,
  };
});
check('zoom keys work while the controls are hidden',
  /scale\(1\.4\)/.test(peeked.transform) && peeked.opacity === '1' && peeked.pointer === 'auto',
  JSON.stringify(peeked));

await page.click('#zoomIn');
await new Promise((r) => setTimeout(r, 700));
const zoomed = await page.evaluate(() => ({
  transform: document.getElementById('stage').style.transform,
  pinScale: getComputedStyle(document.getElementById('stage')).getPropertyValue('--pin-scale'),
  zoomVisible: getComputedStyle(document.querySelector('.zoom')).opacity,
}));
check('zoom button zooms the plan', /scale\(2\.1\)/.test(zoomed.transform), zoomed.transform);
check('pin keeps its size while zooming', Math.abs(Number(zoomed.pinScale) - 1 / 2.1) < 0.01, zoomed.pinScale);
check('zoom controls stay visible once zoomed', zoomed.zoomVisible === '1', zoomed.zoomVisible);
const zoomedRail = await page.evaluate(() => {
  const saved = document.getElementById('savedBtn').getBoundingClientRect();
  const zoom = document.querySelector('.zoom').getBoundingClientRect();
  return { gap: Math.round(zoom.top - saved.bottom) };
});
check('the zoom column opens below the rail without covering it',
  zoomedRail.gap >= 4 && zoomedRail.gap <= 8, JSON.stringify(zoomedRail));
await page.click('#zoomFit');
await new Promise((r) => setTimeout(r, 700));

/* 2 - Places and Tidy sit directly in the tool rail */
const labelsBefore = await page.evaluate(() => getComputedStyle(document.querySelector('.plan text')).opacity);
const railTools = await page.evaluate(() => {
  const tools = document.querySelector('.map-tools');
  const labels = document.getElementById('labelsBtn');
  const tidy = document.getElementById('tidyBtn');
  return {
    labelsInRail: labels.parentElement === tools && !labels.hidden,
    tidyInRail: tidy.parentElement === tools,
    tidyHidden: tidy.hidden,
    planGone: !document.getElementById('planBtn') && !document.getElementById('planMenu'),
    label: labels.textContent.trim(),
    tidyLabel: tidy.textContent.trim(),
  };
});
check('Places and Tidy are direct tool buttons, not a menu',
  railTools.labelsInRail && railTools.tidyInRail && railTools.tidyHidden && railTools.planGone
    && railTools.label === 'Hide Places' && railTools.tidyLabel === 'Tidy',
  JSON.stringify(railTools));
await page.click('#labelsBtn');
await new Promise((r) => setTimeout(r, 300));
const labelsAfter = await page.evaluate(() => ({
  opacity: getComputedStyle(document.querySelector('.plan text')).opacity,
  pressed: document.getElementById('labelsBtn').getAttribute('aria-pressed'),
  label: document.getElementById('labelsText').textContent,
  aria: document.getElementById('labelsBtn').getAttribute('aria-label'),
}));
check('labels toggle hides the hand labels', labelsBefore === '1' && labelsAfter.opacity === '0', `${labelsBefore} → ${labelsAfter.opacity}`);
check('labels toggle updates aria-pressed', labelsAfter.pressed === 'false', labelsAfter.pressed);
check('labels button offers to show them again',
  labelsAfter.label === 'Show Places' && labelsAfter.aria === 'Show Places', JSON.stringify(labelsAfter));
await page.click('#labelsBtn');
await new Promise((r) => setTimeout(r, 300));
const labelsBack = await page.evaluate(() => ({
  label: document.getElementById('labelsText').textContent,
  pressed: document.getElementById('labelsBtn').getAttribute('aria-pressed'),
}));
check('labels button flips back to Hide Places',
  labelsBack.label === 'Hide Places' && labelsBack.pressed === 'true', JSON.stringify(labelsBack));

/* 2b — the one pin-size button cycles full → dots → tiny */
const modeInfo = () => page.evaluate(() => {
  const pin = document.querySelector('.pin');
  const button = document.getElementById('pinSizeBtn');
  return {
    mode: button.dataset.mode,
    label: button.textContent.trim(),
    aria: button.getAttribute('aria-label'),
    dots: document.getElementById('markers').classList.contains('markers--dots'),
    tiny: document.getElementById('markers').classList.contains('markers--tiny'),
    stem: pin ? getComputedStyle(pin.querySelector('.pin__stem')).display : null,
    dot: pin ? getComputedStyle(pin.querySelector('.pin__dot')).display : null,
    display: pin ? getComputedStyle(pin).display : null,
    bubble: pin ? Math.round(pin.querySelector('.pin__bubble').getBoundingClientRect().width) : null,
    hasNumber: pin ? Boolean(pin.querySelector('.pin__num')) : null,
    segments: document.querySelectorAll('.display-modes button').length,
  };
});
const pinMode = await modeInfo();
check('one pin-size button replaces the segmented control',
  pinMode.segments === 0 && pinMode.mode === 'pin' && pinMode.label === 'Full pins',
  JSON.stringify(pinMode));
check('pins default to the full marker', pinMode.stem === 'block' && pinMode.display === 'block', JSON.stringify(pinMode));

await page.click('#pinSizeBtn');
await new Promise((r) => setTimeout(r, 200));
const dotMode = await modeInfo();
check('the button cycles to dots',
  dotMode.mode === 'dot' && dotMode.label === 'Dots' && dotMode.aria === 'Pin size: Dots'
    && dotMode.dots && dotMode.stem === 'none' && dotMode.display === 'block',
  JSON.stringify(dotMode));

await page.click('#pinSizeBtn');
await new Promise((r) => setTimeout(r, 200));
const tinyMode = await modeInfo();
const tinyCard = await page.evaluate(() => !document.getElementById('card').hidden);
check('the button cycles on to tiny pins',
  tinyMode.mode === 'tiny' && tinyMode.tiny && tinyMode.display === 'block' && tinyCard,
  JSON.stringify(tinyMode));
check('tiny pins are small dots with the number in',
  tinyMode.stem === 'none' && tinyMode.dot === 'none' && tinyMode.hasNumber && tinyMode.bubble !== null && tinyMode.bubble < 24,
  JSON.stringify(tinyMode));

await page.click('#pinSizeBtn');
await new Promise((r) => setTimeout(r, 200));
const backToPins = await modeInfo();
check('the cycle wraps back to full pins',
  backToPins.mode === 'pin' && backToPins.stem === 'block', JSON.stringify(backToPins));

/* 2c — pin head size is fixed at the smallest */
const head = await page.evaluate(() => ({
  control: Boolean(document.getElementById('headSizes')),
  buttons: document.querySelectorAll('[data-head]').length,
  scale: getComputedStyle(document.getElementById('markers')).getPropertyValue('--head-scale').trim(),
  width: document.querySelector('.pin__bubble').getBoundingClientRect().width,
}));
check('the S/M/L head size control is gone', !head.control && head.buttons === 0, JSON.stringify(head));
check('pin heads stay at the smallest size', head.scale === '0.8' && Math.abs(head.width - 46.4) < 1, JSON.stringify(head));

/* 2d — find pin lives in the card */
const findPlacement = await page.evaluate(() => {
  const button = document.getElementById('locateBtn');
  return {
    inCard: Boolean(button.closest('#card')),
    inActions: Boolean(button.closest('.card__actions')),
    inTools: Boolean(button.closest('.map-tools')),
    label: button.getAttribute('aria-label'),
  };
});
check('find pin sits in the card actions', findPlacement.inCard && findPlacement.inActions && !findPlacement.inTools, JSON.stringify(findPlacement));
await page.click('#locateBtn');
await new Promise((r) => setTimeout(r, 700));
const found = await page.evaluate(() => {
  const dot = document.querySelector('.pin__dot').getBoundingClientRect();
  return {
    transform: document.getElementById('stage').style.transform,
    x: Math.round(dot.x + dot.width / 2),
    y: Math.round(dot.y + dot.height / 2),
    vw: window.innerWidth,
    vh: window.innerHeight,
  };
});
check('find pin zooms to the selected pin', /scale\(1\.9\)/.test(found.transform), found.transform);
check('find pin centres the selected pin',
  Math.abs(found.x - found.vw / 2) < 20 && Math.abs(found.y - found.vh / 2) < 20, `${found.x},${found.y}`);

await resetBoard();

/* 3 — empty landing, on a first visit with nothing saved */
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

/* Coming back to the bare URL resumes the collection last edited, because the
   board saves as you go. */
await page.goto(`${url}#pins=5109,4714,murple,24,Resume+me`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await new Promise((r) => setTimeout(r, 300));
await page.goto(url, { waitUntil: 'load' });
await page.waitForSelector('.pin');
const resumed = await page.evaluate(() => ({
  pins: document.querySelectorAll('.pin').length,
  title: document.getElementById('spotTitle').textContent,
}));
check('the bare URL resumes the last collection',
  resumed.pins === 1 && resumed.title === 'Murple 24', JSON.stringify(resumed));

/* leave the next section a clean slate */
await resetBoard();
await page.goto(url, { waitUntil: 'load' });

/* 3b — the card can be tucked away and brought back */
await page.goto(`${url}#pins=5109,4714,murple,24,Nice+crimp`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await new Promise((r) => setTimeout(r, 350));
await page.click('#cardHide');
const hiddenCard = await page.evaluate(() => ({
  card: document.getElementById('card').hidden,
  show: !document.getElementById('cardShow').hidden,
  text: document.getElementById('cardShow').textContent.trim(),
  inTools: Boolean(document.getElementById('cardShow').closest('.map-tools')),
  focus: document.activeElement.id,
}));
check('hide button tucks the card away', hiddenCard.card && hiddenCard.show, JSON.stringify(hiddenCard));
check('the details toggle joins the map tools', hiddenCard.inTools, JSON.stringify(hiddenCard));
check('a details button is left behind', hiddenCard.text === 'Details', hiddenCard.text);
const desktopShow = await page.evaluate(() => {
  const el = document.getElementById('cardShow');
  const rect = el.getBoundingClientRect();
  return {
    position: getComputedStyle(el).position,
    left: Math.round(rect.left),
    bottom: Math.round(window.innerHeight - rect.bottom),
    label: getComputedStyle(el.querySelector('span')).display !== 'none',
  };
});
check('desktop → details floats bottom-left with its label',
  desktopShow.position === 'fixed' && desktopShow.left === 18 && desktopShow.bottom === 18 && desktopShow.label,
  JSON.stringify(desktopShow));
await page.click('#cardShow');
const restoredCard = await page.evaluate(() => ({
  card: !document.getElementById('card').hidden,
  show: document.getElementById('cardShow').hidden,
  focus: document.activeElement.id,
}));
check('details button brings the card back', restoredCard.card && restoredCard.show);
check('focus follows the toggle', hiddenCard.focus === 'cardShow' && restoredCard.focus === 'cardHide', `${hiddenCard.focus} → ${restoredCard.focus}`);

/* A card that has been put away stays away as the selection moves: the ring and
   the counter answer the tap, not the panel. */
await page.goto(`${url}#pins=5109,4714,murple,24,Nice+crimp;3100,6200,green,7`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await new Promise((r) => setTimeout(r, 400));
await page.click('#cardHide');
await new Promise((r) => setTimeout(r, 300));
const secondBubble = await page.evaluate(() => {
  const r = document.querySelectorAll('.pin__bubble')[1].getBoundingClientRect();
  return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
});
await page.mouse.click(secondBubble.x, secondBubble.y);
await new Promise((r) => setTimeout(r, 400));
const keptAway = await page.evaluate(() => ({
  card: document.getElementById('card').hidden,
  show: !document.getElementById('cardShow').hidden,
  title: document.getElementById('spotTitle').textContent,
  selected: document.querySelectorAll('.pin.is-selected').length,
}));
check('a collapsed card stays collapsed when another pin is picked',
  keptAway.card && keptAway.show && keptAway.title === 'Green 7' && keptAway.selected === 1,
  JSON.stringify(keptAway));

/* Saving a pin is not a request for the card either. */
await page.click('#addBtn');
await new Promise((r) => setTimeout(r, 250));
const addSpot = await page.evaluate(() => {
  const vp = document.getElementById('viewport').getBoundingClientRect();
  return { x: Math.round(vp.left + vp.width * 0.5), y: Math.round(vp.top + vp.height * 0.55) };
});
await page.mouse.click(addSpot.x, addSpot.y);
await page.waitForSelector('#composer[open]');
await page.click('#savePin');
await new Promise((r) => setTimeout(r, 600));
const savedAway = await page.evaluate(() => ({
  pins: document.querySelectorAll('.pin').length,
  card: document.getElementById('card').hidden,
}));
check('saving a pin leaves a collapsed card collapsed',
  savedAway.pins === 3 && savedAway.card, JSON.stringify(savedAway));
const railTidy = await page.evaluate(() => {
  const tidy = document.getElementById('tidyBtn');
  return {
    hidden: tidy.hidden,
    inRail: tidy.parentElement === document.querySelector('.map-tools'),
    label: tidy.textContent.trim(),
  };
});
check('Tidy appears directly in the rail once there are two pins',
  !railTidy.hidden && railTidy.inRail && railTidy.label === 'Tidy', JSON.stringify(railTidy));

/* A tap on the plan that isn't on a pin lets go of it: the ring, the card and
   the selection in the link all go. */
await page.goto(`${url}#pins=5109,4714,murple,24,Nice+crimp;3100,6200,green,7`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await new Promise((r) => setTimeout(r, 450));
const emptyPlan = await page.evaluate(() => {
  const vp = document.getElementById('viewport').getBoundingClientRect();
  return { x: Math.round(vp.left + vp.width * 0.78), y: Math.round(vp.top + vp.height * 0.28) };
});
await page.mouse.click(emptyPlan.x, emptyPlan.y);
await new Promise((r) => setTimeout(r, 450));
const letGo = await page.evaluate(() => ({
  pins: document.querySelectorAll('.pin').length,
  selected: document.querySelectorAll('.pin.is-selected').length,
  card: document.getElementById('card').hidden,
  chip: document.getElementById('cardShow').hidden,
  sel: /sel=/.test(location.hash),
  note: !document.getElementById('boardNote').hidden,
  noteName: document.getElementById('boardName').textContent,
  noteAdd: !document.getElementById('boardAdd').hidden,
}));
check('a tap on the plan lets the pin go',
  letGo.pins === 2 && letGo.selected === 0 && letGo.card && letGo.chip && !letGo.sel,
  JSON.stringify(letGo));
check('with nothing selected the margin note names the board and offers Add pin',
  letGo.note && /^Shared collection/.test(letGo.noteName) && letGo.noteAdd,
  JSON.stringify(letGo));

/* The board resumes on a bare URL, so start this section from nothing. */
await resetBoard();

await page.goto(url, { waitUntil: 'load' });

const emptyRail = await page.evaluate(() => {
  const tools = document.querySelector('.map-tools').getBoundingClientRect();
  const saved = document.getElementById('savedBtn').getBoundingClientRect();
  const zoom = getComputedStyle(document.querySelector('.zoom'));
  return {
    toolsGap: Math.round(window.innerHeight - tools.bottom),
    savedGap: Math.round(window.innerHeight - saved.bottom),
    zoomHidden: zoom.opacity === '0' && zoom.pointerEvents === 'none',
  };
});
check('with an empty board the rail sits on the bottom edge, clear of hidden zoom controls',
  emptyRail.toolsGap === 18 && emptyRail.savedGap === 18 && emptyRail.zoomHidden,
  JSON.stringify(emptyRail));

/* 4 - tap the plan, compose, create a link */
const box = await page.evaluate(() => {
  const r = document.getElementById('stage').getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
});
const tapX = box.x + box.w * 0.31;
const tapY = box.y + box.h * 0.62;
await page.mouse.click(tapX, tapY);
await page.waitForSelector('#composer[open]');
const composer = await page.evaluate(() => {
  const rect = document.getElementById('composer').getBoundingClientRect();
  return {
    open: document.getElementById('composer').open,
    title: document.getElementById('composerTitle').textContent,
    where: document.getElementById('composerWhere').textContent,
    draft: document.querySelectorAll('.pin--draft').length,
    colours: document.querySelectorAll('.colour').length,
    button: document.getElementById('savePin').textContent,
    cardHidden: document.getElementById('card').hidden,
    noteHidden: document.getElementById('boardNote').hidden,
    pickbarHidden: document.getElementById('pickbar').hidden,
    left: Math.round(rect.left),
    bottom: Math.round(window.innerHeight - rect.bottom),
  };
});
check('tap → composer opens', composer.open && composer.title === 'Drop a pin');
check('the composer takes the margin note’s place as the only panel',
  composer.cardHidden && composer.noteHidden && composer.pickbarHidden
    && composer.left === 18 && composer.bottom === 18,
  JSON.stringify(composer));
check('composer names the area', /near /.test(composer.where), composer.where);
check('composer previews a draft pin', composer.draft === 1);
check('composer lists 9 colours + off-piste', composer.colours === 10, String(composer.colours));
check('the button offers to add the pin', composer.button === 'Add Pin', composer.button);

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

await page.click('#colourChip');
const colourPickerOpen = await page.evaluate(() => ({
  hidden: document.getElementById('colourPicker').hidden,
  expanded: document.getElementById('colourChip').getAttribute('aria-expanded'),
  noteFirst: document.getElementById('pinForm').querySelector('textarea, input')?.id === 'caption',
  numberHidden: document.getElementById('numberEditor').hidden,
  chips: [document.getElementById('colourChipText').textContent, document.getElementById('numberChipText').textContent],
}));
check('the note is the first field, with circuit and number as chips',
  colourPickerOpen.noteFirst && colourPickerOpen.numberHidden
    && colourPickerOpen.chips.join('/') === 'Off-piste/None',
  JSON.stringify(colourPickerOpen));
check('a chip opens its editor only when asked',
  !colourPickerOpen.hidden && colourPickerOpen.expanded === 'true',
  JSON.stringify(colourPickerOpen));
await page.click('[data-colour="green"]');
const colourPickerClosed = await page.evaluate(() => ({
  hidden: document.getElementById('colourPicker').hidden,
  expanded: document.getElementById('colourChip').getAttribute('aria-expanded'),
  chip: document.getElementById('colourChipText').textContent,
}));
check('choosing a swatch fills the chip and closes the palette',
  colourPickerClosed.hidden && colourPickerClosed.expanded === 'false'
    && colourPickerClosed.chip === 'Green',
  JSON.stringify(colourPickerClosed));
await page.type('#caption', 'The good crimp');
await page.click('#savePin');
await new Promise((r) => setTimeout(r, 350));

const created = await page.evaluate(() => {
  const hash = location.hash;
  const fields = hash.replace(/^#pins=/, '').split(';')[0].split(',');
  return {
    hash,
    x: Number(fields[0]) / 10000,
    y: Number(fields[1]) / 10000,
    colour: fields[2],
    number: fields[3],
    caption: fields[4] ? decodeURIComponent(fields[4].replace(/\+/g, '%20')) : '',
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
check('create → dialog closed', !created.dialogOpen);
check('create → panel updated', created.spotTitle === 'Green', created.spotTitle);
check('create → single pin, no draft', created.pinCount === 1 && created.draftCount === 0);
check('create → toast', /pinned/.test(created.toast), created.toast);
const generatedHash = created.hash;

/* 4b — a note naming a circuit picks the colour when none is chosen */
async function openComposerAt(fx, fy) {
  /* A tap only opens the composer on an empty board. */
  await resetBoard();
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
  chips: [document.getElementById('colourChipText').textContent, document.getElementById('numberChipText').textContent],
  detectedChips: document.querySelectorAll('.meta-chip.is-detected').length,
}));
check('note names Irn Bru → swatch selected', detected.selected === 'irn-bru', String(detected.selected));
check('the note fills both chips and marks them as picked up from it',
  detected.chips.join('/') === 'Irn Bru/24' && detected.detectedChips === 2,
  JSON.stringify(detected));
check('detection is explained', /Irn Bru/.test(detected.hint), detected.hint);
check('note supplies the first number', detected.number === '24', detected.number);
check('the number is explained', /note/.test(detected.numberHint), detected.numberHint);
check('the number shows on the draft pin', detected.draftNumber === '24', detected.draftNumber);

await page.click('#savePin');
await new Promise((r) => setTimeout(r, 350));
const detectedHash = await page.evaluate(() => location.hash);
const detectedFields = detectedHash.replace(/^#pins=/, '').split(';')[0].split(',');
check('detected colour travels in the link', detectedFields[2] === 'irn-bru', detectedHash);
check('detected number travels in the link', detectedFields[3] === '24', detectedHash);
const numbered = await page.evaluate(() => ({
  title: document.getElementById('spotTitle').textContent,
  pinNumber: document.querySelector('.pin .pin__num')?.textContent || '',
}));
check('number shows on the card', numbered.title === 'Irn Bru 24', numbered.title);
check('number shows on the pin', numbered.pinNumber === '24', JSON.stringify(numbered));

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
await page.click('#colourChip');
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
await page.click('#numberChip');
const numberEditorOpen = await page.evaluate(() => ({
  hidden: document.getElementById('numberEditor').hidden,
  expanded: document.getElementById('numberChip').getAttribute('aria-expanded'),
  focused: document.activeElement.id,
}));
check('the number chip opens its small editor and focuses the field',
  !numberEditorOpen.hidden && numberEditorOpen.expanded === 'true' && numberEditorOpen.focused === 'number',
  JSON.stringify(numberEditorOpen));
await page.type('#number', '7');
await page.type('#caption', 'murple 24');
const manualNumber = await page.evaluate(() => ({
  number: document.getElementById('number').value,
  hint: document.getElementById('numberHint').hidden,
  colour: document.querySelector('.colour.is-selected')?.dataset.colour,
  draft: document.querySelector('.pin--draft .pin__num')?.textContent || '',
  numberChip: document.getElementById('numberChipText').textContent,
  editorHidden: document.getElementById('numberEditor').hidden,
}));
check('a typed number wins over the note', manualNumber.number === '7' && manualNumber.draft === '7', JSON.stringify(manualNumber));
check('typing in the note closes the number editor and keeps the typed value',
  manualNumber.editorHidden && manualNumber.numberChip === '7', JSON.stringify(manualNumber));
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
const manualFields = manualHash.replace(/^#pins=/, '').split(';')[0].split(',');
check('typed number travels in the link',
  manualFields[3] === '7' && manualFields[2] === 'murple',
  manualHash);

/* 5 — that link reopens the same pin */
await page.goto(`${url}${generatedHash}`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await page.waitForFunction(
  () => !document.getElementById('stage').classList.contains('is-animating'),
  { timeout: 4000 },
);
const reopened = await page.evaluate(() => ({
  title: document.getElementById('spotTitle').textContent,
  caption: document.getElementById('spotCaption').textContent,
  area: document.getElementById('spotArea').textContent,
}));
check('round-trip → colour', reopened.title === 'Green', reopened.title);
check('round-trip → caption', reopened.caption === 'The good crimp', reopened.caption);

/* 5b — edit a pin: move it and change the note */
await page.click('#editBtn');
const picking = await page.evaluate(() => ({
  visible: !document.getElementById('pickbar').hidden,
  text: document.getElementById('pickText').textContent,
  cardHidden: document.getElementById('card').hidden,
  noteHidden: document.getElementById('boardNote').hidden,
}));
check('edit → picking prompt', picking.visible && /new spot/.test(picking.text), picking.text);
check('picking replaces the card in the same margin note',
  picking.cardHidden && picking.noteHidden, JSON.stringify(picking));

/* While picking, existing pins are not targets, so a tap meant for the plan
   cannot select (or hover) the pin it lands beside. */
const pinsInert = await page.evaluate(() => {
  const pin = document.querySelector('.pin');
  if (!pin) return { present: false };
  const body = document.body.classList.contains('is-picking');
  const style = getComputedStyle(pin);
  return {
    present: true,
    picking: body,
    events: style.pointerEvents,
    hoverable: pin.matches(':hover') ? 'hover-capable' : 'not-hovered',
  };
});
check('picking → existing pins stop taking pointer events',
  pinsInert.present && pinsInert.picking && pinsInert.events === 'none',
  JSON.stringify(pinsInert));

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
  selected: document.querySelector('.colour.is-selected')?.dataset.colour,
  button: document.getElementById('savePin').textContent,
}));
check('edit → composer prefilled', edit.title === 'Edit pin' && edit.caption === 'The good crimp');
check('edit → colour preselected', edit.selected === 'green', String(edit.selected));
check('edit → button says update', edit.button === 'Update Pin', edit.button);

await page.evaluate(() => { document.getElementById('caption').value = 'Moved to the good hold'; });
await page.click('#savePin');
await new Promise((r) => setTimeout(r, 350));
const moved = await page.evaluate(() => {
  const fields = location.hash.replace(/^#pins=/, '').split(';')[0].split(',');
  return {
    hash: location.hash,
    x: Number(fields[0]) / 10000,
    y: Number(fields[1]) / 10000,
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
await resetBoard();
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
await page.goto(`${url}#pins=5600,700`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
const bare = await page.evaluate(() => ({
  title: document.getElementById('spotTitle').textContent,
  area: document.getElementById('spotArea').textContent,
  captionHidden: document.getElementById('spotCaption').hidden,
  tag: Boolean(document.querySelector('.pin__bubble svg')),
}));
check('bare coordinate → off-piste title', bare.title === 'Off-piste', bare.title);
check('bare coordinate → area', bare.area === 'Comp Wall', bare.area);
check('bare coordinate → no caption row', bare.captionHidden);
check('bare coordinate → pin shows the tag icon', bare.tag, String(bare.tag));

/* 6b — a board of several pins */
const board = [
  '5109,4714,murple,24,Nice+crimp',
  '3100,6200,green,,The+good+crimp',
  '7000,7000,wasp,7,Wasp+7',
].join(';');
await page.goto(`${url}#pins=${board}`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
const boardView = await page.evaluate(() => ({
  pins: document.querySelectorAll('.pin').length,
  selected: document.querySelectorAll('.pin.is-selected').length,
  title: document.getElementById('spotTitle').textContent,
  problems: !document.getElementById('problemsBtn').hidden,
  count: document.getElementById('pinPos').textContent,
  docTitle: document.title,
}));
check('board → three pins', boardView.pins === 3, String(boardView.pins));
check('board → exactly one selected', boardView.selected === 1, String(boardView.selected));
check('board → card shows the first pin', boardView.title === 'Murple 24', boardView.title);
check('board → the pin counter counts them', boardView.problems && boardView.count === '1 / 3', boardView.count);
check('board → document title counts pins', boardView.docTitle === '3 pins — Pinboard', boardView.docTitle);

/* The marker bubbles are placed around their pins: none may overlap another
   bubble or sit on a wall line. Wait for the fit animation to settle. */
await page.waitForFunction(
  () => !document.getElementById('stage').classList.contains('is-animating'),
  { timeout: 4000 },
);
await new Promise((r) => setTimeout(r, 250));
const boardBubbles = await page.evaluate(() => {
  const pins = [...document.querySelectorAll('.pin')];
  const bubbles = pins.map((pin) => {
    const r = pin.querySelector('.pin__bubble').getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  });
  const dots = pins.map((pin) => {
    const r = pin.querySelector('.pin__dot').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });

  let overlaps = 0;
  for (let i = 0; i < bubbles.length; i += 1) {
    for (let j = i + 1; j < bubbles.length; j += 1) {
      const a = bubbles[i];
      const b = bubbles[j];
      if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) overlaps += 1;
    }
  }

  /* A bubble must never sit over a pin's exact spot (its dot). */
  let dotsCovered = 0;
  for (const bubble of bubbles) {
    const cx = (bubble.left + bubble.right) / 2;
    const cy = (bubble.top + bubble.bottom) / 2;
    const radius = (bubble.right - bubble.left) / 2;
    for (const dot of dots) {
      if (Math.hypot(cx - dot.x, cy - dot.y) < radius) dotsCovered += 1;
    }
  }

  /* Re-read the wall centre lines (every <path> is a wall or outline). */
  const svg = document.querySelector('#plan svg');
  const box = svg.viewBox.baseVal;
  const root = svg.getCTM().inverse();
  const stage = document.getElementById('stage').getBoundingClientRect();
  const number = /-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?/g;
  const segs = [];
  for (const path of svg.querySelectorAll('path')) {
    const m = root.multiply(path.getCTM());
    const at = (x, y) => [
      (m.a * x + m.c * y + m.e - box.x) / box.width,
      (m.b * x + m.d * y + m.f - box.y) / box.height,
    ];
    let from = null;
    for (const [, cmd, args] of (path.getAttribute('d') || '').matchAll(/([MC])([^MC]*)/g)) {
      const n = (args.match(number) || []).map(Number);
      if (cmd === 'M') from = [n[0], n[1]];
      else if (from) {
        for (let k = 0; k + 5 < n.length; k += 6) {
          const to = [n[k + 4], n[k + 5]];
          segs.push([...at(from[0], from[1]), ...at(to[0], to[1])]);
          from = to;
        }
      }
    }
  }
  const hitsWall = (r) => {
    const cx = (r.left + r.right) / 2;
    const cy = (r.top + r.bottom) / 2;
    const radius = (r.right - r.left) / 2;
    const distance = (px, py, ax, ay, bx, by) => {
      const dx = bx - ax;
      const dy = by - ay;
      const len = dx * dx + dy * dy;
      const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
      return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
    };
    return segs.some(([ax, ay, bx, by]) => distance(
      cx, cy,
      stage.left + ax * stage.width, stage.top + ay * stage.height,
      stage.left + bx * stage.width, stage.top + by * stage.height,
    ) <= radius + 1);
  };

  return {
    bubbles: bubbles.length,
    overlaps,
    dotsCovered,
    onWall: bubbles.filter((bubble) => hitsWall(bubble)).length,
  };
});
check('board → marker bubbles are placed without overlapping',
  boardBubbles.bubbles === 3 && boardBubbles.overlaps === 0,
  JSON.stringify(boardBubbles));
check('board → marker bubbles never cover a pin dot',
  boardBubbles.dotsCovered === 0,
  JSON.stringify(boardBubbles));
check('board → marker bubbles keep clear of the walls',
  boardBubbles.onWall === 0,
  JSON.stringify(boardBubbles));

/* the board in dots mode (used by the README) */
await page.click('#pinSizeBtn');
await new Promise((r) => setTimeout(r, 250));
await shot('dots.png');
await page.click('#pinSizeBtn');
await page.click('#pinSizeBtn');
await new Promise((r) => setTimeout(r, 250));

/* Where the platform can share files, the share sheet gets a per-pin image. */
await page.evaluate(() => {
  window.__share = null;
  navigator.canShare = (data) => Boolean(data && data.files && data.files.length);
  navigator.share = async (data) => { window.__share = data; };
});
await page.click('#shareBtn');
await page.waitForFunction(() => window.__share !== null, { timeout: 8000 });
const shareImage = await page.evaluate(async () => {
  const data = window.__share;
  const file = data && data.files && data.files[0];
  if (!file) return { files: data && data.files ? data.files.length : 0 };
  const bitmap = await createImageBitmap(file);
  return {
    files: data.files.length,
    type: file.type,
    size: file.size,
    width: bitmap.width,
    height: bitmap.height,
  };
});
check('share → carries a per-pin image',
  shareImage.files === 1 && shareImage.type === 'image/png'
    && shareImage.size > 1000 && shareImage.width === 1200 && shareImage.height > 1000,
  JSON.stringify(shareImage));

/* With a share sheet the card offers Share plus a spare copy button; without
   one the same button becomes the copy action and the spare goes away. Each
   variant gets its own page so the stubbed API cannot leak between them. */
const shareChrome = () => page.evaluate(() => ({
  label: document.getElementById('shareBtnText').textContent.trim(),
  aria: document.getElementById('shareBtn').getAttribute('aria-label'),
  copyShown: !document.getElementById('copyBtn').hidden,
  iconIsShare: document.getElementById('shareBtnIcon').innerHTML.includes('M12 15V3'),
}));

const sheetPage = await browser.newPage();
await sheetPage.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
await sheetPage.evaluateOnNewDocument(() => {
  Object.defineProperty(navigator, 'share', { value: () => Promise.resolve(), configurable: true });
});
await sheetPage.goto(`${url}#pins=${board}`, { waitUntil: 'load' });
await sheetPage.waitForSelector('.pin');
const withSheet = await sheetPage.evaluate(() => ({
  label: document.getElementById('shareBtnText').textContent.trim(),
  aria: document.getElementById('shareBtn').getAttribute('aria-label'),
  copyShown: !document.getElementById('copyBtn').hidden,
  iconIsShare: document.getElementById('shareBtnIcon').innerHTML.includes('M12 15V3'),
}));
check('with a share sheet the card shows Share and a copy button',
  withSheet.label === 'Share' && withSheet.copyShown && withSheet.iconIsShare,
  JSON.stringify(withSheet));
await sheetPage.close();

const plainPage = await browser.newPage();
await plainPage.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
await plainPage.evaluateOnNewDocument(() => {
  Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
});
await plainPage.goto(`${url}#pins=${board}`, { waitUntil: 'load' });
await plainPage.waitForSelector('.pin');
const noSheet = await plainPage.evaluate(() => ({
  label: document.getElementById('shareBtnText').textContent.trim(),
  aria: document.getElementById('shareBtn').getAttribute('aria-label'),
  copyShown: !document.getElementById('copyBtn').hidden,
  iconIsShare: document.getElementById('shareBtnIcon').innerHTML.includes('M12 15V3'),
}));
check('without a share sheet the button becomes Copy link',
  noSheet.label === 'Copy link' && noSheet.aria === 'Copy the link'
    && !noSheet.copyShown && !noSheet.iconIsShare,
  JSON.stringify(noSheet));
await plainPage.close();

await new Promise((r) => setTimeout(r, 400));

await new Promise((r) => setTimeout(r, 400));
await page.evaluate(() => document.activeElement?.blur());
await shot('board.png');

await page.click('#problemsBtn');
await new Promise((r) => setTimeout(r, 300));
const list = await page.evaluate(() => ({
  inCard: !document.getElementById('cardList').hidden && document.getElementById('cardDetails').hidden,
  modal: Boolean(document.getElementById('problems')),
  rows: document.querySelectorAll('.problem').length,
  selected: document.querySelectorAll('.problem.is-selected').length,
  first: document.querySelector('.problem__title').textContent,
  cardVisible: !document.getElementById('card').hidden,
  title: document.getElementById('spotTitle').textContent,
  pressed: document.getElementById('problemsBtn').getAttribute('aria-pressed'),
  headVisible: !document.getElementById('cardHide').closest('.card__head').hidden,
  top: Math.round(document.getElementById('card').getBoundingClientRect().top),
}));
check('the list replaces the card, not a modal', list.inCard && !list.modal && list.cardVisible, JSON.stringify(list));
check('problems list opens with every pin', list.rows === 3, String(list.rows));
check('problems list marks the selection', list.selected === 1, String(list.selected));
check('problems list labels the rows', list.first === 'Murple 24', list.first);
check('the pin counter opens the list',
  list.title === 'Problems' && list.pressed === 'true' && list.headVisible, JSON.stringify(list));

/* The share row belongs to the card, not to the details panel, so it is still
   on screen — and still works — while the list is showing. */
const listShare = await page.evaluate(() => {
  const button = document.getElementById('shareBtn');
  const rect = button.getBoundingClientRect();
  return {
    inDetails: Boolean(button.closest('#cardDetails')),
    visible: rect.width > 0 && rect.height > 0,
    locateHidden: document.getElementById('locateBtn').hidden,
    editHidden: document.getElementById('editBtn').hidden,
    removeHidden: document.getElementById('removeBtn').hidden,
    separatorHidden: document.getElementById('cardActionsSep').hidden,
  };
});
check('sharing stays available in the list view',
  !listShare.inDetails && listShare.visible, JSON.stringify(listShare));
check('pin-only controls step aside in the list view',
  listShare.locateHidden && listShare.editHidden
    && listShare.removeHidden && listShare.separatorHidden,
  JSON.stringify(listShare));

await shot('card-list.png');

await page.evaluate(() => { navigator.share = undefined; });
await page.click('#shareBtn');
await new Promise((r) => setTimeout(r, 600));
const listCopyToast = await page.evaluate(() => document.getElementById('toastText').textContent);
check('list → share falls back to copy', /Link copied/.test(listCopyToast), listCopyToast);

await page.evaluate(() => document.getElementById('problemsBtn').click());
await new Promise((r) => setTimeout(r, 250));

await page.evaluate(() => document.querySelectorAll('.problem')[2].click());
await new Promise((r) => setTimeout(r, 400));
const jumped = await page.evaluate(() => ({
  title: document.getElementById('spotTitle').textContent,
  backToDetails: !document.getElementById('cardDetails').hidden && document.getElementById('cardList').hidden,
  pressed: document.getElementById('problemsBtn').getAttribute('aria-pressed'),
  pin: document.querySelector('.pin.is-selected .pin__num')?.textContent,
}));
check('picking from the list selects that pin',
  jumped.title === 'Wasp 7' && jumped.pin === '7' && jumped.backToDetails && jumped.pressed === 'false',
  JSON.stringify(jumped));

/* The selected pin travels in the link, so a shared link opens on it. */
const selectedHash = await page.evaluate(() => location.hash);
check('selecting a pin puts it in the link', /[#&]sel=2\b/.test(selectedHash), selectedHash);

await page.goto(`${url}${selectedHash}`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
const reopenedSelection = await page.evaluate(() => ({
  title: document.getElementById('spotTitle').textContent,
  selectedNumber: document.querySelector('.pin.is-selected .pin__num')?.textContent,
  card: !document.getElementById('card').hidden,
}));
check('a link reopens on the selected pin',
  reopenedSelection.title === 'Wasp 7' && reopenedSelection.selectedNumber === '7' && reopenedSelection.card,
  JSON.stringify(reopenedSelection));

/* adding a fourth pin from the tools */
await page.click('#addBtn');
await new Promise((r) => setTimeout(r, 200));
const tap = await page.evaluate(() => {
  const r = document.getElementById('viewport').getBoundingClientRect();
  return { x: r.left + r.width * 0.6, y: r.top + r.height * 0.3 };
});
await page.mouse.click(tap.x, tap.y);
await page.waitForSelector('#composer[open]');
await page.type('#caption', 'Blue 9');
await page.click('#savePin');
await new Promise((r) => setTimeout(r, 450));
const added = await page.evaluate(() => ({
  pins: document.querySelectorAll('.pin').length,
  tuples: location.hash.replace(/^#pins=/, '').split(';').length,
  title: document.getElementById('spotTitle').textContent,
  count: document.getElementById('pinPos').textContent,
}));
check('add → a fourth pin appears', added.pins === 4, String(added.pins));
check('add → the link carries four pins', added.tuples === 4, String(added.tuples));
check('add → the new pin is selected', added.title === 'Blue 9', added.title);
check('add → the pin counter follows', added.count === '4 / 4', added.count);

/* removing a pin */
await page.click('#removeBtn');
const armedText = await page.evaluate(() => document.getElementById('removeBtn').textContent);
await page.click('#removeBtn');
await new Promise((r) => setTimeout(r, 400));
const removed = await page.evaluate(() => ({
  pins: document.querySelectorAll('.pin').length,
  tuples: location.hash.replace(/^#pins=/, '').split(';').length,
  title: document.getElementById('spotTitle').textContent,
}));
check('remove → asks first', armedText === 'Remove?', armedText);
check('remove → three pins remain', removed.pins === 3 && removed.tuples === 3, JSON.stringify(removed));
check('remove → selection moves to a neighbour', Boolean(removed.title), removed.title);

/* 6c — collections: the board you are on is one of them */
await resetBoard();
await page.goto(`${url}#pins=${board}`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await new Promise((r) => setTimeout(r, 400));

const col_opened = await page.evaluate(() => {
  const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
  return { store, hash: location.hash };
});
check('opening a link starts a collection',
  Boolean(col_opened.store) && col_opened.store.items.length === 1
    && col_opened.store.current === col_opened.store.items[0].id,
  JSON.stringify(col_opened.store && col_opened.store.items.map((entry) => entry.name)));
check('the link collection is named for what it is',
  col_opened.store.items[0].name === 'Shared collection', col_opened.store.items[0].name);

/* A reload of the same link is the same collection, not a duplicate. */
await page.reload({ waitUntil: 'load' });
await page.waitForSelector('.pin');
await new Promise((r) => setTimeout(r, 300));
const col_reloaded = await page.evaluate(() =>
  JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null').items.length);
check('reloading the same link keeps one collection', col_reloaded === 1, String(col_reloaded));

/* Editing is saving: there is no second step. */
await page.click('#editBtn');
const col_editSpot = await page.evaluate(() => {
  /* Measured in the viewport, not the stage: a zoomed board's stage can stand
     taller than the window, putting a "30% of the stage" point under the
     picking bar. */
  const r = document.getElementById('viewport').getBoundingClientRect();
  return { x: Math.round(r.x + r.width * 0.55), y: Math.round(r.y + r.height * 0.5) };
});
await page.mouse.click(col_editSpot.x, col_editSpot.y);
await page.waitForSelector('#composer[open]');
await page.click('#savePin');
await new Promise((r) => setTimeout(r, 600));
const col_autosaved = await page.evaluate(() => {
  const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
  const current = store.items.find((entry) => entry.id === store.current);
  return { x: current.pins[0].x, pins: current.pins.length };
});
check('editing saves the collection without asking',
  col_autosaved.pins === 3 && col_autosaved.x !== 0.5109, JSON.stringify(col_autosaved));

await page.click('#savedBtn');
await page.waitForSelector('#collections[open]');
await new Promise((r) => setTimeout(r, 300));
const col_sheet = await page.evaluate(() => ({
  rows: [...document.querySelectorAll('.collec')].map((el) => ({
    name: el.querySelector('.collec__name').textContent,
    meta: el.querySelector('.collec__meta').textContent,
    current: el.classList.contains('is-current'),
    badge: (el.querySelector('.collec__badge') || {}).textContent || '',
  })),
  saveForm: Boolean(document.getElementById('savedName')),
}));
check('the sheet lists collections and marks the current one',
  col_sheet.rows.length === 1 && col_sheet.rows[0].current && col_sheet.rows[0].badge === 'Current',
  JSON.stringify(col_sheet.rows));
check('a row says how much is in it', /^3 pins · /.test(col_sheet.rows[0].meta), col_sheet.rows[0].meta);
check('there is no separate save form to fill in', col_sheet.saveForm === false);
const col_inline = await page.evaluate(() => {
  const row = document.querySelector('.collec.is-current');
  const inline = row.querySelector('.collec__inline');
  const more = row.querySelector('.collec__more');
  return {
    shown: Boolean(inline) && getComputedStyle(inline).display !== 'none',
    moreHidden: getComputedStyle(more).display === 'none',
    actions: [...inline.querySelectorAll('.collec__act')].map((button) => button.textContent.trim()),
  };
});
check('a row with room shows Rename and Delete directly on the line',
  col_inline.shown && col_inline.moreHidden && col_inline.actions.join('|') === 'Rename|Delete',
  JSON.stringify(col_inline));

await page.click('#newCollectionBtn');
await new Promise((r) => setTimeout(r, 200));
const col_prompt = await page.evaluate(() => {
  const form = document.getElementById('newCollectionForm');
  const input = document.getElementById('newCollectionName');
  const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
  return {
    shown: !form.hidden,
    focused: document.activeElement === input,
    selected: input.selectionStart === 0 && input.selectionEnd === input.value.length,
    value: input.value,
    count: store.items.length,
    sheetOpen: document.getElementById('collections').open,
  };
});
check('New collection asks for a name before adding anything',
  col_prompt.shown && col_prompt.focused && col_prompt.selected
    && col_prompt.value === 'New collection' && col_prompt.count === 1 && col_prompt.sheetOpen,
  JSON.stringify(col_prompt));

/* the Collections sheet (used by the README) */
await shot('saved.png');

await page.keyboard.press('Backspace');
await page.keyboard.press('Enter');
await new Promise((r) => setTimeout(r, 150));
const col_blank = await page.evaluate(() => {
  const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
  return {
    shown: !document.getElementById('newCollectionForm').hidden,
    status: document.getElementById('collectionsStatusText').textContent,
    count: store.items.length,
  };
});
check('an empty name keeps the prompt open',
  col_blank.shown && /name/i.test(col_blank.status) && col_blank.count === 1,
  JSON.stringify(col_blank));

await page.type('#newCollectionName', 'Project board');
await page.keyboard.press('Enter');
await new Promise((r) => setTimeout(r, 600));
const col_created = await page.evaluate(() => {
  const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
  return {
    names: store.items.map((entry) => entry.name),
    currentName: (store.items.find((entry) => entry.id === store.current) || {}).name,
    pins: document.querySelectorAll('.pin').length,
    hash: location.hash,
    open: document.getElementById('collections').open,
  };
});
check('New collection adds the named empty one and opens it',
  col_created.names.length === 2 && col_created.currentName === 'Project board' && col_created.pins === 0,
  JSON.stringify(col_created));
check('the new collection clears the link', col_created.hash === '', col_created.hash);
check('choosing a collection closes the sheet', !col_created.open);

await page.click('#savedBtn');
await page.waitForSelector('#collections[open]');
await new Promise((r) => setTimeout(r, 250));
await page.click('.collec.is-current .collec__inline .collec__rename-act');
await new Promise((r) => setTimeout(r, 200));
const col_renaming = await page.evaluate(() => {
  const input = document.querySelector('.collec__rename');
  return { present: Boolean(input), focused: document.activeElement === input };
});
check('rename happens in the row itself', col_renaming.present && col_renaming.focused, JSON.stringify(col_renaming));

await page.click('.collec__rename', { clickCount: 3 });
await page.type('.collec__rename', 'Sunday session');
await page.keyboard.press('Enter');
await new Promise((r) => setTimeout(r, 300));
const col_named = await page.evaluate(() =>
  JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null').items.map((entry) => entry.name));
check('the typed name is kept', col_named.includes('Sunday session'), JSON.stringify(col_named));

/* A name too long to share its line with the buttons tucks them behind ⋯. */
await page.click('.collec.is-current .collec__inline .collec__rename-act');
await new Promise((r) => setTimeout(r, 150));
await page.click('.collec__rename', { clickCount: 3 });
await page.type('.collec__rename', 'W'.repeat(40));
await page.keyboard.press('Enter');
await new Promise((r) => setTimeout(r, 300));
const col_compact = await page.evaluate(() => {
  const row = document.querySelector('.collec.is-current');
  const inline = row.querySelector('.collec__inline');
  const more = row.querySelector('.collec__more');
  return {
    moreShown: getComputedStyle(more).display !== 'none',
    inlineHidden: getComputedStyle(inline).display === 'none',
  };
});
check('when the name leaves no room, actions tuck behind the more button',
  col_compact.moreShown && col_compact.inlineHidden, JSON.stringify(col_compact));
await page.click('.collec.is-current .collec__more');
await new Promise((r) => setTimeout(r, 150));
const col_tucked = await page.evaluate(() => {
  const menu = document.querySelector('.collec.is-current .collec__menu');
  return {
    shown: Boolean(menu) && getComputedStyle(menu).display !== 'none',
    actions: [...(menu ? menu.querySelectorAll('.collec__act') : [])].map((b) => b.textContent.trim()),
  };
});
check('the more button opens the tucked-away actions',
  col_tucked.shown && col_tucked.actions.join('|') === 'Rename|Delete', JSON.stringify(col_tucked));
await page.click('.collec.is-current .collec__more');
await new Promise((r) => setTimeout(r, 120));

/* Opening another collection replaces the board; nothing is lost, because the
   one being left was already saved. */
await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.collec')];
  const other = rows.find((el) => !el.classList.contains('is-current'));
  other.querySelector('.collec__body').click();
});
await new Promise((r) => setTimeout(r, 700));
const col_switched = await page.evaluate(() => ({
  pins: document.querySelectorAll('.pin').length,
  hash: location.hash,
  open: document.getElementById('collections').open,
}));
check('opening a collection loads its pins', col_switched.pins === 3, JSON.stringify(col_switched));
check('the link follows the collection', /pins=/.test(col_switched.hash), col_switched.hash);
check('the sheet closes once a collection is open', !col_switched.open);

await page.click('#savedBtn');
await page.waitForSelector('#collections[open]');
await new Promise((r) => setTimeout(r, 250));
await page.click('#duplicateBtn');
await new Promise((r) => setTimeout(r, 600));
const col_copied = await page.evaluate(() => {
  const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
  const current = store.items.find((entry) => entry.id === store.current);
  return { count: store.items.length, name: current.name, pins: current.pins.length };
});
check('Duplicate copies the current collection',
  col_copied.count === 3 && / copy$/.test(col_copied.name) && col_copied.pins === 3, JSON.stringify(col_copied));

/* 6c2 — start again asks inside the sheet, and is undoable */
await page.click('#savedBtn');
await page.waitForSelector('#collections[open]');
await new Promise((r) => setTimeout(r, 250));
await page.click('#startAgainBtn');
await new Promise((r) => setTimeout(r, 200));
const col_asked = await page.evaluate(() => ({
  shown: !document.getElementById('startAgainAsk').hidden,
  text: document.getElementById('startAgainText').textContent,
  sheetOpen: document.getElementById('collections').open,
  dialogs: document.querySelectorAll('dialog[open]').length,
}));
check('start again asks in the sheet, not in another dialog',
  col_asked.shown && col_asked.sheetOpen && col_asked.dialogs === 1, JSON.stringify(col_asked));
check('the question says what will be cleared', /Clear all 3 pins/.test(col_asked.text), col_asked.text);

await page.click('#startAgainYes');
await new Promise((r) => setTimeout(r, 600));
const col_cleared = await page.evaluate(() => {
  const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
  const current = store.items.find((entry) => entry.id === store.current);
  return {
    pins: document.querySelectorAll('.pin').length,
    storedPins: current.pins.length,
    count: store.items.length,
    hash: location.hash,
    toast: document.getElementById('toastText').textContent,
  };
});
check('start again empties the collection but keeps it',
  col_cleared.pins === 0 && col_cleared.storedPins === 0 && col_cleared.count === 3 && col_cleared.hash === '',
  JSON.stringify(col_cleared));
check('clearing is undoable from the toast', /cleared/i.test(col_cleared.toast), col_cleared.toast);

await page.click('#toastAction');
await new Promise((r) => setTimeout(r, 700));
const col_restoredBoard = await page.evaluate(() => {
  const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
  const current = store.items.find((entry) => entry.id === store.current);
  return { pins: document.querySelectorAll('.pin').length, stored: current.pins.length, hash: location.hash };
});
check('undo restores the pins and the collection',
  col_restoredBoard.pins === 3 && col_restoredBoard.stored === 3 && /pins=/.test(col_restoredBoard.hash),
  JSON.stringify(col_restoredBoard));

await page.click('#savedBtn');
await page.waitForSelector('#collections[open]');
await new Promise((r) => setTimeout(r, 250));
await rowAction(page, '.collec.is-current', 'collec__delete');
await new Promise((r) => setTimeout(r, 200));
const col_armedDelete = await page.evaluate(() => {
  const row = document.querySelector('.collec.is-current');
  const button = [...row.querySelectorAll('.collec__delete')]
    .find((candidate) => candidate.getClientRects().length > 0);
  return {
    text: button ? button.textContent : '',
    rows: document.querySelectorAll('.collec').length,
  };
});
check('deleting a collection asks first',
  col_armedDelete.text === 'Delete?' && col_armedDelete.rows === 3, JSON.stringify(col_armedDelete));

await rowAction(page, '.collec.is-current', 'collec__delete');
await new Promise((r) => setTimeout(r, 300));
const col_deleted = await page.evaluate(() => ({
  rows: document.querySelectorAll('.collec').length,
  status: document.getElementById('collectionsStatusText').textContent,
}));
check('confirming deletes the collection',
  col_deleted.rows === 2 && /Deleted/.test(col_deleted.status), JSON.stringify(col_deleted));

await page.click('#collectionsUndo');
await new Promise((r) => setTimeout(r, 250));
const col_undeleted = await page.evaluate(() => ({
  rows: document.querySelectorAll('.collec').length,
  status: document.getElementById('collectionsStatusText').textContent,
}));
check('undo restores the deleted collection',
  col_undeleted.rows === 3 && /Restored/.test(col_undeleted.status), JSON.stringify(col_undeleted));

/* 6c3 — export and import are buttons in the sheet */
await page.evaluate(() => document.getElementById('collections').close());
await resetBoard();
await page.goto(`${url}#pins=5109,4714,murple,24,Only`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await new Promise((r) => setTimeout(r, 300));

await page.evaluate(() => {
  window.__downloads = [];
  window.__exportBlobs = [];
  const realClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function patched() {
    if (this.download) { window.__downloads.push(this.download); return; }
    return realClick.call(this);
  };
  const realCreate = URL.createObjectURL;
  URL.createObjectURL = function patched(blob) {
    window.__exportBlobs.push(blob);
    return realCreate.call(URL, blob);
  };
});

await page.click('#savedBtn');
await page.waitForSelector('#collections[open]');
await new Promise((r) => setTimeout(r, 250));
const col_files = await page.evaluate(() => ({
  buttons: [...document.querySelectorAll('.collections__files button')].map((b) => b.textContent.trim()),
  dialogs: document.querySelectorAll('dialog[open]').length,
}));
check('files are plain buttons in the sheet',
  col_files.buttons.join('|') === 'Import…|Export everything' && col_files.dialogs === 1,
  JSON.stringify(col_files));

await page.click('#exportAllBtn');
await new Promise((r) => setTimeout(r, 250));
const col_exportedAll = await page.evaluate(async () => {
  const blob = window.__exportBlobs[window.__exportBlobs.length - 1];
  const payload = blob ? JSON.parse(await blob.text()) : null;
  return {
    status: document.getElementById('collectionsStatusText').textContent,
    files: window.__downloads.slice(),
    dialogs: document.querySelectorAll('dialog[open]').length,
    payload,
  };
});
check('export everything writes one full file',
  /Exported everything/.test(col_exportedAll.status)
    && col_exportedAll.files.join('|') === 'pin-share-all.json'
    && col_exportedAll.dialogs === 1
    && col_exportedAll.payload.collections.length === 1
    && col_exportedAll.payload.board.length === 1
    && col_exportedAll.payload.prefs.labels === true,
  JSON.stringify({ status: col_exportedAll.status, files: col_exportedAll.files, dialogs: col_exportedAll.dialogs }));

await page.evaluate(() => document.getElementById('collections').close());
await resetBoard();

const col_sendFile = async (payload) => {
  await page.evaluate((text) => {
    const input = document.getElementById('importFile');
    const file = new File([text], 'collections.json', { type: 'application/json' });
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, JSON.stringify(payload));
  await new Promise((r) => setTimeout(r, 500));
};

await col_sendFile({
  app: 'pin-share', version: 2,
  collections: [
    { id: 'imp1', name: 'Imported one', savedAt: 1, pins: [{ x: 0.2, y: 0.2, colour: 'green', number: '5', caption: '' }] },
    { id: 'imp2', name: 'Imported two', savedAt: 2, pins: [{ x: 0.3, y: 0.3, colour: '', number: '', caption: '' }] },
  ],
});
const col_importedNames = await page.evaluate(() =>
  JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null').items.map((entry) => entry.name));
check('import merges the collections in the file',
  col_importedNames.length === 2 && col_importedNames.includes('Imported one') && col_importedNames.includes('Imported two'),
  JSON.stringify(col_importedNames));

/* The old `sets` shape still reads, so files exported before the rename import. */
await resetBoard();
await col_sendFile({
  app: 'pin-share', version: 1,
  sets: [{ id: 'old1', name: 'From an old file', savedAt: 3, pins: [{ x: 0.4, y: 0.4, colour: 'red', number: '9', caption: '' }] }],
});
const col_legacyNames = await page.evaluate(() =>
  JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null').items.map((entry) => entry.name));
check('an old sets file still imports', col_legacyNames.includes('From an old file'), JSON.stringify(col_legacyNames));

/* A file that also carries a board opens it as a collection of its own. */
await resetBoard();
await col_sendFile({
  app: 'pin-share', version: 2,
  collections: [{ id: 'imp3', name: 'Imported three', savedAt: 3, pins: [{ x: 0.4, y: 0.4, colour: 'red', number: '9', caption: '' }] }],
  board: [{ x: 0.7, y: 0.7, colour: 'wasp', number: '7', caption: 'Wasp 7' }],
  selected: 0,
  prefs: { labels: false, pinMode: 'dot' },
});
const col_importedAll = await page.evaluate(() => ({
  names: JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null').items.map((entry) => entry.name),
  hash: location.hash,
  labelsPressed: document.getElementById('labelsBtn').getAttribute('aria-pressed'),
  mode: document.getElementById('pinSizeBtn').dataset.mode,
}));
check('import brings in the board and settings too',
  col_importedAll.names.includes('Imported three')
    && col_importedAll.names.includes('Imported board')
    && /wasp,7/.test(col_importedAll.hash)
    && col_importedAll.labelsPressed === 'false'
    && col_importedAll.mode === 'dot',
  JSON.stringify(col_importedAll));

/* Put the display preferences back: tiny → full, and labels on again. */
await page.evaluate(() => {
  while (document.getElementById('pinSizeBtn').dataset.mode !== 'pin') {
    document.getElementById('pinSizeBtn').click();
  }
});
await page.click('#labelsBtn');
await new Promise((r) => setTimeout(r, 200));

/* 6c3b - importing a changed collection under the same id keeps both versions */
await resetBoard();
const importOne = (caption) => page.evaluate((text) => {
  const payload = {
    app: 'pin-share', version: 2,
    collections: [{
      id: 'same-id', name: 'Sunday', savedAt: 1,
      pins: [{ x: 0.4, y: 0.4, colour: 'red', number: '9', caption: text }],
    }],
  };
  const input = document.getElementById('importFile');
  const file = new File([JSON.stringify(payload)], 'collections.json', { type: 'application/json' });
  const dt = new DataTransfer();
  dt.items.add(file);
  input.files = dt.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}, caption);
await importOne('First version');
await new Promise((r) => setTimeout(r, 400));
await importOne('Second version');
await new Promise((r) => setTimeout(r, 400));
const conflictImported = await page.evaluate(() => {
  const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
  return {
    names: store.items.map((entry) => entry.name),
    captions: store.items.map((entry) => entry.pins[0] && entry.pins[0].caption),
    ids: store.items.map((entry) => entry.id),
    status: document.getElementById('collectionsStatusText').textContent,
  };
});
check('a changed collection under a held id is kept as an imported copy',
  conflictImported.names.includes('Sunday') && conflictImported.names.includes('Sunday (imported)')
    && conflictImported.captions.includes('First version') && conflictImported.captions.includes('Second version')
    && new Set(conflictImported.ids).size === 2,
  JSON.stringify(conflictImported));
check('the import result says the changed version became an imported copy',
  /imported copy/.test(conflictImported.status), conflictImported.status);

await importOne('Second version');
await new Promise((r) => setTimeout(r, 400));
const conflictAgain = await page.evaluate(() => {
  const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
  return {
    count: store.items.length,
    status: document.getElementById('collectionsStatusText').textContent,
  };
});
check('importing the same changed file again makes no further copy',
  conflictAgain.count === 2 && /already here/.test(conflictAgain.status),
  JSON.stringify(conflictAgain));

/* 6c4 - a full collection list refuses new work, never evicts, and says so */
await resetBoard();
const fullIds = await page.evaluate(() => {
  const items = Array.from({ length: 25 }, (_, i) => ({
    id: `full${i}`, name: `Kept ${i}`, savedAt: 1,
    pins: [{ x: 0.5, y: 0.5, colour: 'blue', number: String(i + 1), caption: 'Kept' }],
  }));
  localStorage.setItem('pinboard.collections.v1', JSON.stringify({ current: 'full0', items }));
  return items.map((entry) => entry.id);
});
await page.goto(url, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await page.click('#savedBtn');
await page.waitForSelector('#collections[open]');
await new Promise((r) => setTimeout(r, 250));
await page.click('#newCollectionBtn');
await new Promise((r) => setTimeout(r, 150));
await page.click('#newCollectionYes');
await new Promise((r) => setTimeout(r, 200));
const fullNew = await page.evaluate(() => {
  const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
  return {
    status: document.getElementById('collectionsStatusText').textContent,
    ids: store.items.map((entry) => entry.id),
    current: store.current,
    rows: document.querySelectorAll('.collec').length,
  };
});
check('a full list refuses a new collection instead of dropping the oldest',
  fullNew.ids.length === 25 && JSON.stringify(fullNew.ids) === JSON.stringify(fullIds) && fullNew.rows === 25,
  JSON.stringify(fullNew.ids));
check('the refusal says why and leaves the current collection alone',
  /25 collections/.test(fullNew.status) && fullNew.current === 'full0', fullNew.status);

await page.goto(`${url}#pins=7000,7000,wasp,7,From+a+link`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await new Promise((r) => setTimeout(r, 250));
const fullLink = await page.evaluate(() => {
  const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
  return {
    ids: store.items.map((entry) => entry.id),
    shown: document.getElementById('spotCaption').textContent,
    warning: document.getElementById('savedBtn').classList.contains('has-warning'),
  };
});
check('a link at the limit still opens without evicting a saved collection',
  JSON.stringify(fullLink.ids) === JSON.stringify(fullIds) && fullLink.shown === 'From a link',
  JSON.stringify(fullLink.ids));
check('the unsaved link board marks Saved as needing attention', fullLink.warning);

await page.click('#savedBtn');
await page.waitForSelector('#collections[open]');
await new Promise((r) => setTimeout(r, 250));
const fullSheet = await page.evaluate(() => ({
  warningShown: !document.getElementById('collectionsWarning').hidden,
  warning: document.getElementById('collectionsWarning').textContent,
}));
check('the sheet explains why the board is not in Saved',
  fullSheet.warningShown && /full/.test(fullSheet.warning), fullSheet.warning);

/* Delete one collection, then edit the link's board: it now has room to save. */
await rowAction(page, '.collec', 'collec__delete');
await new Promise((r) => setTimeout(r, 150));
await rowAction(page, '.collec', 'collec__delete');
await new Promise((r) => setTimeout(r, 300));
await page.keyboard.press('Escape');
await new Promise((r) => setTimeout(r, 200));
await page.click('#editBtn');
await new Promise((r) => setTimeout(r, 200));
const editAt = await page.evaluate(() => {
  const r = document.getElementById('viewport').getBoundingClientRect();
  return { x: r.left + r.width * 0.62, y: r.top + r.height * 0.35 };
});
await page.mouse.click(editAt.x, editAt.y);
await page.waitForSelector('#composer[open]');
await page.click('#savePin');
await new Promise((r) => setTimeout(r, 500));
const fullSaved = await page.evaluate(() => {
  const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
  const entry = store.items.find((item) => item.name === 'Shared collection');
  return {
    count: store.items.length,
    saved: Boolean(entry),
    warning: document.getElementById('savedBtn').classList.contains('has-warning'),
    warningHidden: document.getElementById('collectionsWarning').hidden,
  };
});
check('the link board saves once a collection was removed',
  fullSaved.count === 25 && fullSaved.saved && !fullSaved.warning && fullSaved.warningHidden,
  JSON.stringify(fullSaved));

/* 6c5 - a failed browser write is reported, not described as saved */
await resetBoard();
await page.goto(`${url}#pins=5109,4714,murple,24,Keep+me`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await page.evaluate(() => {
  const real = Storage.prototype.setItem;
  window.__restoreSetItem = () => { Storage.prototype.setItem = real; };
  Storage.prototype.setItem = function patched(key, value) {
    if (key === 'pinboard.collections.v1') throw new DOMException('full', 'QuotaExceededError');
    return real.call(this, key, value);
  };
});
await page.click('#removeBtn');
await page.click('#removeBtn');
await new Promise((r) => setTimeout(r, 300));
const failedWrite = await page.evaluate(() => {
  const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
  return {
    stored: store.items[0].pins.map((pin) => pin.caption),
    warning: document.getElementById('savedBtn').classList.contains('has-warning'),
    toast: document.getElementById('toastText').textContent,
  };
});
check('a failed save leaves the stored collection untouched',
  JSON.stringify(failedWrite.stored) === JSON.stringify(['Keep me']), JSON.stringify(failedWrite.stored));
check('a failed save marks Saved and says not saved in the toast',
  failedWrite.warning && /not saved/i.test(failedWrite.toast), JSON.stringify(failedWrite));

await page.click('#savedBtn');
await page.waitForSelector('#collections[open]');
await new Promise((r) => setTimeout(r, 200));
const failedSheet = await page.evaluate(() => ({
  shown: !document.getElementById('collectionsWarning').hidden,
  text: document.getElementById('collectionsWarning').textContent,
}));
check('the sheet says changes are not being saved and suggests an export',
  failedSheet.shown && /being saved/.test(failedSheet.text) && /Export/.test(failedSheet.text),
  failedSheet.text);
await page.keyboard.press('Escape');
await new Promise((r) => setTimeout(r, 150));
await page.evaluate(() => window.__restoreSetItem());
await page.click('#undoBtn');
await new Promise((r) => setTimeout(r, 400));
const recovered = await page.evaluate(() => ({
  warning: document.getElementById('savedBtn').classList.contains('has-warning'),
  warningHidden: document.getElementById('collectionsWarning').hidden,
  pins: document.querySelectorAll('.pin').length,
}));
check('a later successful save clears the warning',
  !recovered.warning && recovered.warningHidden && recovered.pins === 1, JSON.stringify(recovered));

/* 6c6 - two tabs share the store without editing each other's collection */
await resetBoard();
await page.evaluate(() => {
  localStorage.setItem('pinboard.collections.v1', JSON.stringify({
    current: 'alpha',
    items: [
      { id: 'alpha', name: 'Alpha', savedAt: 1, pins: [{ x: 0.3, y: 0.3, colour: 'blue', number: '1', caption: 'Alpha pin' }] },
      { id: 'beta', name: 'Beta', savedAt: 1, pins: [{ x: 0.5, y: 0.5, colour: 'green', number: '2', caption: 'Beta pin' }] },
    ],
  }));
});
await page.goto(url, { waitUntil: 'load' });
await page.waitForSelector('.pin');
const other = await browser.newPage();
await other.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
other.on('pageerror', (e) => errors.push(`other: ${e}`));
other.on('console', (m) => { if (m.type() === 'error') errors.push(`other: ${m.text()}`); });
await other.goto(url, { waitUntil: 'load' });
await other.waitForSelector('.pin');

/* The other tab opens Beta, changing the shared current pointer. */
await other.click('#savedBtn');
await other.waitForSelector('#collections[open]');
await new Promise((r) => setTimeout(r, 200));
await other.evaluate(() => {
  const row = [...document.querySelectorAll('.collec')].find((item) => item.querySelector('.collec__name').textContent === 'Beta');
  row.querySelector('.collec__body').click();
});
await new Promise((r) => setTimeout(r, 600));
const otherBeta = await other.evaluate(() => ({
  title: document.getElementById('spotTitle').textContent,
  caption: document.getElementById('spotCaption').textContent,
}));
check('the other tab opens Beta', otherBeta.caption === 'Beta pin', JSON.stringify(otherBeta));

/* This tab still edits Alpha, not Beta just because Beta became current.
   Puppeteer will only click inside the foreground tab. */
await page.bringToFront();
await page.click('#removeBtn');
await page.click('#removeBtn');
await new Promise((r) => setTimeout(r, 400));
const isolated = await page.evaluate(() => {
  const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
  const alpha = store.items.find((entry) => entry.id === 'alpha');
  const beta = store.items.find((entry) => entry.id === 'beta');
  return {
    current: store.current,
    alphaPins: alpha.pins.length,
    betaPins: beta.pins.map((pin) => pin.caption),
    pagePins: document.querySelectorAll('.pin').length,
  };
});
check('a save follows this tab’s collection, not the pointer another tab moved',
  isolated.alphaPins === 0 && JSON.stringify(isolated.betaPins) === JSON.stringify(['Beta pin'])
    && isolated.current === 'beta' && isolated.pagePins === 0,
  JSON.stringify(isolated));

/* Both tabs open the same collection; an edit in one refreshes the other. */
await resetBoard();
await page.evaluate(() => {
  localStorage.setItem('pinboard.collections.v1', JSON.stringify({
    current: 'shared-tab',
    items: [{
      id: 'shared-tab', name: 'Shared tab', savedAt: 1,
      pins: [{ x: 0.5, y: 0.5, colour: 'purple', number: '4', caption: 'Before' }],
    }],
  }));
});
await page.goto(url, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await other.goto(url, { waitUntil: 'load' });
await other.waitForSelector('.pin');
await other.bringToFront();
await other.click('#editBtn');
await new Promise((r) => setTimeout(r, 200));
const otherSpot = await other.evaluate(() => {
  const r = document.getElementById('viewport').getBoundingClientRect();
  return { x: r.left + r.width * 0.55, y: r.top + r.height * 0.4 };
});
await other.mouse.click(otherSpot.x, otherSpot.y);
await other.waitForSelector('#composer[open]');
await other.click('#caption', { clickCount: 3 });
await other.type('#caption', 'From other tab');
await other.click('#savePin');
await new Promise((r) => setTimeout(r, 600));
await page.waitForFunction(() => document.getElementById('spotCaption').textContent === 'From other tab', { timeout: 4000 });
const refreshed = await page.evaluate(() => ({
  caption: document.getElementById('spotCaption').textContent,
  pins: document.querySelectorAll('.pin').length,
  undoDisabled: document.getElementById('undoBtn').disabled,
  toast: document.getElementById('toastText').textContent,
  hash: location.hash,
}));
check('an edit in the other tab refreshes this board and its link',
  refreshed.caption === 'From other tab' && refreshed.pins === 1 && /purple,4,From\+other\+tab/.test(refreshed.hash),
  JSON.stringify(refreshed));
check('the refreshed board starts a fresh history and says where it came from',
  refreshed.undoDisabled && /another tab/.test(refreshed.toast), JSON.stringify(refreshed));

/* Deleting the collection in the other tab keeps this board on screen and
   detaches it, so the next edit saves it as a new collection. */
await other.click('#savedBtn');
await other.waitForSelector('#collections[open]');
await new Promise((r) => setTimeout(r, 200));
await rowAction(other, '.collec.is-current', 'collec__delete');
await new Promise((r) => setTimeout(r, 150));
await rowAction(other, '.collec.is-current', 'collec__delete');
await new Promise((r) => setTimeout(r, 400));
await page.waitForFunction(() => document.getElementById('savedBtn').classList.contains('has-warning'), { timeout: 4000 });
const detached = await page.evaluate(() => {
  const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
  return {
    items: store.items.length,
    pins: document.querySelectorAll('.pin').length,
    caption: document.getElementById('spotCaption').textContent,
    warning: document.getElementById('collectionsWarning').textContent,
    toast: document.getElementById('toastText').textContent,
  };
});
check('deleting the collection in one tab leaves the board visible in the other',
  detached.items === 0 && detached.pins === 1 && detached.caption === 'From other tab',
  JSON.stringify(detached));
check('the detached board says the collection went and warns it is not saved',
  /deleted in another tab/.test(detached.warning) && /another tab/.test(detached.toast),
  JSON.stringify(detached));

await page.bringToFront();
await page.click('#addBtn');
await new Promise((r) => setTimeout(r, 200));
const newSpot = await page.evaluate(() => {
  const r = document.getElementById('viewport').getBoundingClientRect();
  return { x: r.left + r.width * 0.68, y: r.top + r.height * 0.32 };
});
await page.mouse.click(newSpot.x, newSpot.y);
await page.waitForSelector('#composer[open]');
await page.click('#savePin');
await new Promise((r) => setTimeout(r, 500));
const resaved = await page.evaluate(() => {
  const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
  const entry = store.items[0];
  return {
    items: store.items.length,
    pins: entry ? entry.pins.length : 0,
    warning: document.getElementById('savedBtn').classList.contains('has-warning'),
  };
});
check('the detached board saves as a new collection on its next edit',
  resaved.items === 1 && resaved.pins === 2 && !resaved.warning, JSON.stringify(resaved));

/* A composer open in this tab must not overwrite an edit made in the other tab. */
const seedTwoTabs = async (caption) => {
  await resetBoard();
  await page.evaluate((text) => {
    localStorage.setItem('pinboard.collections.v1', JSON.stringify({
      current: 'room',
      items: [{
        id: 'room', name: 'Room', savedAt: 1,
        pins: [{ x: 0.5, y: 0.5, colour: 'purple', number: '4', caption: text }],
      }],
    }));
  }, caption);
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await other.goto(url, { waitUntil: 'load' });
  await other.waitForSelector('.pin');
};
const editPinOn = async (target, caption) => {
  await target.bringToFront();
  await target.click('#editBtn');
  await new Promise((r) => setTimeout(r, 200));
  const spot = await target.evaluate(() => {
    const r = document.getElementById('viewport').getBoundingClientRect();
    return { x: r.left + r.width * 0.55, y: r.top + r.height * 0.4 };
  });
  await target.mouse.click(spot.x, spot.y);
  await target.waitForSelector('#composer[open]');
  await target.click('#caption', { clickCount: 3 });
  await target.type('#caption', caption);
  await target.click('#savePin');
  await new Promise((r) => setTimeout(r, 600));
};

await seedTwoTabs('Base');
await page.bringToFront();
await page.click('#editBtn');
await new Promise((r) => setTimeout(r, 200));
const roomSpot = await page.evaluate(() => {
  const r = document.getElementById('viewport').getBoundingClientRect();
  return { x: r.left + r.width * 0.45, y: r.top + r.height * 0.45 };
});
await page.mouse.click(roomSpot.x, roomSpot.y);
await page.waitForSelector('#composer[open]');
await page.click('#caption', { clickCount: 3 });
await page.type('#caption', 'My change');

await editPinOn(other, 'Other tab wins');
const pendingToast = await page.evaluate(() => document.getElementById('toastText').textContent);
check('a change in the other tab is noticed while the composer is open',
  /another tab/i.test(pendingToast), pendingToast);

await page.bringToFront();
await page.click('#savePin');
await new Promise((r) => setTimeout(r, 500));
await page.waitForFunction(() => /another tab/i.test(document.getElementById('toastText').textContent), { timeout: 4000 });
const conflictSave = await page.evaluate(() => {
  const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
  return {
    names: store.items.map((entry) => entry.name),
    captions: store.items.map((entry) => entry.pins[0].caption),
    card: document.getElementById('spotCaption').textContent,
    toast: document.getElementById('toastText').textContent,
    warning: document.getElementById('savedBtn').classList.contains('has-warning'),
  };
});
check('saving a composer after the other tab changed the collection keeps both versions',
  conflictSave.names.includes('Room') && conflictSave.names.includes('Room copy')
    && conflictSave.captions.includes('Other tab wins') && conflictSave.captions.includes('My change')
    && conflictSave.card === 'My change' && !conflictSave.warning,
  JSON.stringify(conflictSave));
check('the toast explains that the edit went into a copy',
  /Room copy/.test(conflictSave.toast) && /another tab/.test(conflictSave.toast), conflictSave.toast);

/* If that save also fails, the local edit stays on screen with Undo; the other
   tab's stored version is not allowed to replace it when the composer closes. */
await seedTwoTabs('Base');
await page.bringToFront();
await page.click('#editBtn');
await new Promise((r) => setTimeout(r, 200));
await page.mouse.click(roomSpot.x, roomSpot.y);
await page.waitForSelector('#composer[open]');
await page.click('#caption', { clickCount: 3 });
await page.type('#caption', 'My unsaved change');
await editPinOn(other, 'Other tab wins');
await page.bringToFront();
await page.evaluate(() => {
  const real = Storage.prototype.setItem;
  window.__restoreSetItem = () => { Storage.prototype.setItem = real; };
  Storage.prototype.setItem = function patched(key, value) {
    if (key === 'pinboard.collections.v1') throw new DOMException('full', 'QuotaExceededError');
    return real.call(this, key, value);
  };
});
await page.click('#savePin');
await new Promise((r) => setTimeout(r, 600));
const failedConflict = await page.evaluate(() => {
  const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
  return {
    stored: store.items.map((entry) => entry.pins[0].caption),
    items: store.items.length,
    card: document.getElementById('spotCaption').textContent,
    pins: document.querySelectorAll('.pin').length,
    warning: document.getElementById('savedBtn').classList.contains('has-warning'),
    undoDisabled: document.getElementById('undoBtn').disabled,
    toast: document.getElementById('toastText').textContent,
  };
});
check('a failed save after a remote change keeps the local edit and its undo',
  failedConflict.card === 'My unsaved change' && failedConflict.pins === 1
    && failedConflict.warning && !failedConflict.undoDisabled,
  JSON.stringify(failedConflict));
check('the failed conflict save leaves the other tab’s stored version intact',
  failedConflict.items === 1 && JSON.stringify(failedConflict.stored) === JSON.stringify(['Other tab wins'])
    && /not saved/i.test(failedConflict.toast),
  JSON.stringify(failedConflict));
await page.evaluate(() => window.__restoreSetItem());

/* Undoing a deletion in the other tab reattaches this untouched board. */
await seedTwoTabs('Stay');
await other.bringToFront();
await other.click('#savedBtn');
await other.waitForSelector('#collections[open]');
await new Promise((r) => setTimeout(r, 200));
await rowAction(other, '.collec.is-current', 'collec__delete');
await new Promise((r) => setTimeout(r, 150));
await rowAction(other, '.collec.is-current', 'collec__delete');
await new Promise((r) => setTimeout(r, 400));
await page.waitForFunction(() => document.getElementById('savedBtn').classList.contains('has-warning'), { timeout: 4000 });
await other.click('#collectionsUndo');
await new Promise((r) => setTimeout(r, 400));
await page.waitForFunction(() => !document.getElementById('savedBtn').classList.contains('has-warning'), { timeout: 4000 });
const reattached = await page.evaluate(() => ({
  pins: document.querySelectorAll('.pin').length,
  card: document.getElementById('spotCaption').textContent,
  toast: document.getElementById('toastText').textContent,
}));
check('undoing the other tab’s deletion reconnects the detached board',
  reattached.pins === 1 && reattached.card === 'Stay' && /Reconnected/.test(reattached.toast),
  JSON.stringify(reattached));
await page.bringToFront();
await page.click('#removeBtn');
await page.click('#removeBtn');
await new Promise((r) => setTimeout(r, 400));
const rejoined = await page.evaluate(() => {
  const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
  return { items: store.items.length, id: store.items[0] && store.items[0].id, pins: store.items[0] && store.items[0].pins.length };
});
check('the reconnected board edits the restored collection, not a duplicate',
  rejoined.items === 1 && rejoined.id === 'room' && rejoined.pins === 0, JSON.stringify(rejoined));

await other.close();
await resetBoard();

/* 6d - a new pin continues the last numbered circuit */
const addPinAt = async (fx, fy) => {
  await page.click('#addBtn');
  await new Promise((r) => setTimeout(r, 200));
  const at = await page.evaluate((rx, ry) => {
    const r = document.getElementById('viewport').getBoundingClientRect();
    return { x: r.left + r.width * rx, y: r.top + r.height * ry };
  }, fx, fy);
  await page.mouse.click(at.x, at.y);
  await page.waitForSelector('#composer[open]');
};
const draftValues = () => page.evaluate(() => ({
  colour: document.querySelector('.colour.is-selected')?.dataset.colour,
  number: document.getElementById('number').value,
  hint: !document.getElementById('numberHint').hidden,
}));

await page.goto(`${url}#pins=5109,4714,murple,24,First`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await addPinAt(0.6, 0.35);
const inherited = await draftValues();
check('new pin inherits the last colour', inherited.colour === 'murple', inherited.colour);
check('new pin counts the number up', inherited.number === '25', inherited.number);
check('inherited values are not flagged as detected', !inherited.hint);
await page.click('#savePin');
await new Promise((r) => setTimeout(r, 400));
const chained = await page.evaluate(() => location.hash);
check('the chain writes both pins', /murple,24,/.test(chained) && /murple,25,/.test(chained), chained);

await addPinAt(0.55, 0.45);
const third = await draftValues();
check('the next pin keeps counting', third.number === '26', third.number);
await page.evaluate(() => document.getElementById('composer').close());

await page.goto(`${url}#pins=5109,4714,wasp,07,First`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await addPinAt(0.6, 0.35);
const padded = await draftValues();
check('leading zeros are kept', padded.number === '08', padded.number);
await page.evaluate(() => document.getElementById('composer').close());

await page.goto(`${url}#pins=5109,4714,murple,,First`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await addPinAt(0.6, 0.35);
const noInherit = await draftValues();
check('no number on the last pin means no inheritance',
  noInherit.colour === '' && noInherit.number === '',
  JSON.stringify(noInherit));
await page.evaluate(() => document.getElementById('composer').close());

/* 6e — the 40-pin cap and long-link warning */
const many = Array.from({ length: 41 }, (_, i) => `${1000 + i * 50},${1000 + i * 50},blue,${i},`).join(';');
await page.goto(`${url}#pins=${many}`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
const capped = await page.evaluate(() => ({
  pins: document.querySelectorAll('.pin').length,
  dense: document.getElementById('markers').classList.contains('markers--dense'),
}));
check('a link cannot carry more than 40 pins', capped.pins === 40, String(capped.pins));
check('large boards use compact pins', capped.dense);
await page.click('#addBtn');
const capToast = await page.evaluate(() => document.getElementById('toast').textContent);
check('adding past the cap is refused', /40 pins/.test(capToast), capToast);

const longPins = Array.from({ length: 40 }, (_, i) => `${1000 + i * 40},${1000 + i * 40},blue,${i},${'x'.repeat(100)}`).join(';');
await page.goto(`${url}#pins=${longPins}`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await page.waitForFunction(() => !document.getElementById('shareBtn').hidden, { timeout: 5000 });
/* One share action: with no share sheet it copies, and still warns on length.
   (Deleting navigator.share does nothing — it is on the prototype — so shadow it.) */
await page.evaluate(() => { navigator.share = undefined; });
await page.click('#shareBtn');
await new Promise((r) => setTimeout(r, 1500));
const longToast = await page.evaluate(() => document.getElementById('toast').textContent);
check('long links warn when copied', /long/i.test(longToast), longToast);
await page.evaluate(() => { navigator.share = undefined; });

/* 7 — network + console */
const nonFile = requests.filter((u) => !u.startsWith('file://') && !u.startsWith('data:') && !u.startsWith('blob:'));
check('no external requests', nonFile.length === 0, nonFile.join(', '));
check('no console errors', errors.length === 0, errors.join(' | '));

/* 8 — mobile */
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.goto(`${url}#pins=5109,4714,murple,24,Nice+crimp`, { waitUntil: 'load' });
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
const modesRight = await page.evaluate(() => Math.round(document.getElementById('pinSizeBtn').getBoundingClientRect().right));
check('mobile → the pin-size button sits inside the screen', modesRight <= 380, String(modesRight));
const zoomPosition = await page.evaluate(() => {
  const zoom = document.querySelector('.zoom').getBoundingClientRect();
  const card = document.getElementById('card').getBoundingClientRect();
  return {
    top: Math.round(zoom.top),
    bottom: Math.round(zoom.bottom),
    width: Math.round(zoom.width),
    height: Math.round(zoom.height),
    right: Math.round(window.innerWidth - zoom.right),
    cardTop: Math.round(card.top),
    viewportH: window.innerHeight,
  };
});
check('mobile → zoom controls move to the top of the screen',
  zoomPosition.top >= 8 && zoomPosition.bottom < zoomPosition.viewportH / 2, JSON.stringify(zoomPosition));
check('mobile → zoom controls are a horizontal row', zoomPosition.width > zoomPosition.height, JSON.stringify(zoomPosition));
check('mobile → zoom controls stay inside the screen', zoomPosition.right >= 0, JSON.stringify(zoomPosition));
check('mobile → zoom controls clear the card', zoomPosition.bottom < zoomPosition.cardTop, JSON.stringify(zoomPosition));

await page.click('#addBtn');
await new Promise((r) => setTimeout(r, 250));
const pickingChrome = await page.evaluate(() => {
  const zoom = document.querySelector('.zoom').getBoundingClientRect();
  const pickbar = document.getElementById('pickbar').getBoundingClientRect();
  const overlap = !(pickbar.left > zoom.right || pickbar.right < zoom.left
    || pickbar.top > zoom.bottom || pickbar.bottom < zoom.top);
  return { picking: document.body.classList.contains('is-picking'), overlap };
});
check('mobile → picking bar clears the zoom controls', pickingChrome.picking && !pickingChrome.overlap, JSON.stringify(pickingChrome));
await page.click('#pickCancel');
await new Promise((r) => setTimeout(r, 250));
await shot('mobile.png');

await page.click('#zoomFit');
await new Promise((r) => setTimeout(r, 750));
/* L — the zoom controls only appear once the plan is zoomed in. A wheel zoom
   started from fit peeks them in, then the zoomed state keeps them. */
await page.evaluate(() => {
  const r = document.getElementById('viewport').getBoundingClientRect();
  window.__wheelAt = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
});
const wheelAt = await page.evaluate(() => window.__wheelAt);
await page.mouse.move(wheelAt.x, wheelAt.y);
await page.mouse.wheel({ deltaY: -300 });await new Promise((r) => setTimeout(r, 750));
const zoomedChrome = await page.evaluate(() => {
  const zoom = getComputedStyle(document.querySelector('.zoom'));
  return { zoomed: document.body.classList.contains('is-zoomed'), opacity: zoom.opacity, pointer: zoom.pointerEvents };
});
check('mobile → zoom controls return once zoomed in',
  zoomedChrome.zoomed && zoomedChrome.opacity === '1' && zoomedChrome.pointer === 'auto',
  JSON.stringify(zoomedChrome));

await page.click('#zoomFit');
await new Promise((r) => setTimeout(r, 2400));
const fitted = await page.evaluate(() => {
  const card = document.getElementById('card').getBoundingClientRect();
  const stage = document.getElementById('stage').getBoundingClientRect();
  const tools = document.querySelector('.map-tools').getBoundingClientRect();
  const zoom = getComputedStyle(document.querySelector('.zoom'));
  return {
    fitsAboveSheet: stage.top >= -1 && stage.bottom <= card.top + 1,
    fitsAcross: stage.left >= -1 && stage.right <= window.innerWidth + 1,
    toolsAboveSheet: tools.bottom <= card.top + 1,
    zoomHidden: zoom.opacity === '0' && zoom.pointerEvents === 'none',
  };
});
check('mobile → fit view sits above the card', fitted.fitsAboveSheet, JSON.stringify(fitted));
check('mobile → fit view fits across the screen', fitted.fitsAcross);
check('mobile → map tools clear the card', fitted.toolsAboveSheet);
check('mobile → zoom controls hide again at fit', fitted.zoomHidden, JSON.stringify(fitted));

/* A phone opens the card as one summary line — the pin, its area, the stepper —
   with the note and the buttons a chevron away. */
const summary = await page.evaluate(() => {
  const card = document.getElementById('card');
  const actions = document.querySelector('.card__actions');
  return {
    peek: card.classList.contains('card--peek'),
    height: Math.round(card.getBoundingClientRect().height),
    actionsHidden: getComputedStyle(actions).display === 'none',
    chevron: document.getElementById('cardHide').getAttribute('aria-label'),
  };
});
check('mobile → the card opens as a summary line',
  summary.peek && summary.height <= 60 && summary.actionsHidden
    && summary.chevron === 'Show pin details',
  JSON.stringify(summary));

const peekBottom = await page.evaluate(() => Math.round(document.getElementById('stage').getBoundingClientRect().bottom));

await page.click('#cardHide');
await new Promise((r) => setTimeout(r, 500));
const expanded = await page.evaluate(() => {
  const card = document.getElementById('card');
  const actions = document.querySelector('.card__actions');
  return {
    peek: card.classList.contains('card--peek'),
    height: Math.round(card.getBoundingClientRect().height),
    actionsVisible: getComputedStyle(actions).display !== 'none',
    chevron: document.getElementById('cardHide').getAttribute('aria-label'),
    bottom: Math.round(document.getElementById('stage').getBoundingClientRect().bottom),
  };
});
check('mobile → the chevron opens the rest of the card',
  !expanded.peek && expanded.actionsVisible && expanded.chevron === 'Hide pin details'
    && expanded.height > summary.height + 40,
  JSON.stringify(expanded));
check('mobile → the whole card costs the plan room', expanded.bottom < peekBottom, `${peekBottom} → ${expanded.bottom}`);

/* The card competes with the plan for a phone screen, so even opened it is kept
   to a summary and one row of actions; edit and remove share that row rather
   than adding one of their own. */
const compact = await page.evaluate(() => {
  const card = document.getElementById('card').getBoundingClientRect();
  const actions = document.querySelector('.card__actions').getBoundingClientRect();
  const edit = document.getElementById('editBtn');
  const share = document.getElementById('shareBtn');
  const centre = (el) => {
    const r = el.getBoundingClientRect();
    return r.top + r.height / 2;
  };
  return {
    height: Math.round(card.height),
    shareOfScreen: Math.round((card.height / window.innerHeight) * 100),
    editInActions: Boolean(edit.closest('.card__actions')),
    removeInActions: Boolean(document.getElementById('removeBtn').closest('.card__actions')),
    /* the links are shorter than the buttons, so compare centres, not tops */
    sameRow: Math.abs(centre(edit) - centre(share)) <= 2,
    actionsHeight: Math.round(actions.height),
  };
});
check('mobile → the card is kept to a summary and one action row',
  compact.height <= 145 && compact.actionsHeight <= 40, JSON.stringify(compact));
check('mobile → edit and remove share the action row',
  compact.editInActions && compact.removeInActions && compact.sameRow, JSON.stringify(compact));

const fitBottom = expanded.bottom;
await page.click('#cardHide');
await new Promise((r) => setTimeout(r, 500));
const freed = await page.evaluate(() => ({
  card: document.getElementById('card').hidden,
  show: !document.getElementById('cardShow').hidden,
  bottom: Math.round(document.getElementById('stage').getBoundingClientRect().bottom),
}));
check('mobile → hiding the card gives the plan more room', freed.card && freed.show && freed.bottom > fitBottom + 40, `${fitBottom} → ${freed.bottom}`);

const detailsTool = await page.evaluate(() => {
  const show = document.getElementById('cardShow');
  const tools = document.querySelector('.map-tools').getBoundingClientRect();
  const rect = show.getBoundingClientRect();
  const span = show.querySelector('span');
  return {
    visible: !show.hidden,
    labelShown: getComputedStyle(span).display !== 'none',
    /* it stands in the card's corner rather than the tools' row */
    left: Math.round(rect.left),
    fromBottom: Math.round(window.innerHeight - rect.bottom),
    size: { w: Math.round(rect.width), h: Math.round(rect.height) },
    clearsTools: rect.top >= tools.bottom - 1 || rect.right <= tools.left + 1,
    expanded: show.getAttribute('aria-expanded'),
    controls: show.getAttribute('aria-controls'),
    aria: show.getAttribute('aria-label'),
  };
});
check('mobile → the details chip is an icon in the card’s corner',
  detailsTool.visible && !detailsTool.labelShown
    && detailsTool.left === 12 && detailsTool.fromBottom === 12
    && detailsTool.size.w === 36 && detailsTool.clearsTools,
  JSON.stringify(detailsTool));
check('mobile → the icon still says what it does',
  detailsTool.aria === 'Show pin details' && detailsTool.expanded === 'false'
    && detailsTool.controls === 'card',
  JSON.stringify(detailsTool));

/* The card and its icon take turns: one of them is always there while a pin is
   selected, and the icon is only the stand-in. */
await page.click('#cardShow');
await new Promise((r) => setTimeout(r, 500));
const whileOpen = await page.evaluate(() => ({
  card: !document.getElementById('card').hidden,
  chip: document.getElementById('cardShow').hidden,
}));
check('mobile → the icon steps aside while the card is open',
  whileOpen.card && whileOpen.chip, JSON.stringify(whileOpen));

await page.click('#cardHide');
await new Promise((r) => setTimeout(r, 300));
await page.click('#cardHide');
await new Promise((r) => setTimeout(r, 450));
const pairWhenAway = await page.evaluate(() => ({
  card: document.getElementById('card').hidden,
  chip: !document.getElementById('cardShow').hidden,
}));
check('mobile → away, the card leaves its icon behind',
  pairWhenAway.card && pairWhenAway.chip, JSON.stringify(pairWhenAway));

const toolbar = await page.evaluate(() => {
  const rect = document.querySelector('.map-tools').getBoundingClientRect();
  const centres = ['pinSizeBtn', 'addBtn', 'labelsBtn', 'savedBtn']
    .map((id) => document.getElementById(id).getBoundingClientRect())
    .map((r) => r.top + r.height / 2);
  return {
    height: Math.round(rect.height),
    left: Math.round(rect.left),
    right: Math.round(rect.right),
    vw: window.innerWidth,
    rowSpread: Math.round(Math.max(...centres) - Math.min(...centres)),
  };
});
check('mobile → all the bottom controls share one line',
  toolbar.height <= 44 && toolbar.rowSpread <= 4 && toolbar.left >= 0 && toolbar.right <= toolbar.vw,
  JSON.stringify(toolbar));

/* The labelled Details button must not cost the row its single line, even on a
   narrow phone. */
await page.setViewport({ width: 360, height: 780, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await new Promise((r) => setTimeout(r, 400));
const narrow = await page.evaluate(() => {
  const rect = document.querySelector('.map-tools').getBoundingClientRect();
  const rows = new Set([...document.querySelectorAll('.map-tools > *')]
    .filter((el) => !el.hidden && getComputedStyle(el).position === 'static')
    .map((el) => Math.round(el.getBoundingClientRect().top)));
  const chip = document.getElementById('cardShow');
  const span = chip.querySelector('span');
  const chipRect = chip.getBoundingClientRect();
  return {
    rows: rows.size,
    height: Math.round(rect.height),
    left: Math.round(rect.left),
    right: Math.round(rect.right),
    vw: window.innerWidth,
    chip: {
      left: Math.round(chipRect.left),
      size: Math.round(chipRect.width),
      label: getComputedStyle(span).display !== 'none',
    },
  };
});
check('mobile → the controls still share one line at 360px',
  narrow.rows === 1 && narrow.height <= 40 && narrow.left >= 0 && narrow.right <= narrow.vw,
  JSON.stringify(narrow));
check('mobile → the icon stays put on a narrow phone',
  narrow.chip.size === 36 && narrow.chip.left === 12 && !narrow.chip.label,
  JSON.stringify(narrow.chip));

await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await new Promise((r) => setTimeout(r, 400));

await page.click('#cardShow');
await new Promise((r) => setTimeout(r, 500));
const backToFit = await page.evaluate(() => {
  const card = document.getElementById('card');
  return {
    card: !card.hidden,
    peek: card.classList.contains('card--peek'),
    bottom: Math.round(document.getElementById('stage').getBoundingClientRect().bottom),
  };
});
check('mobile → details brings back the summary line, not the whole card',
  backToFit.card && backToFit.peek && Math.abs(backToFit.bottom - peekBottom) <= 2,
  `${peekBottom} → ${backToFit.bottom}`);

/* Whether the card was left alone survives a reload, like the snap choice. */
await page.click('#cardHide');
await page.click('#cardHide');
await new Promise((r) => setTimeout(r, 400));
const rememberedBefore = await page.evaluate(() => ({
  hidden: document.getElementById('card').hidden,
  stored: localStorage.getItem('pinboard.card.v1'),
}));
await page.reload({ waitUntil: 'load' });
await page.waitForSelector('.pin');
await new Promise((r) => setTimeout(r, 500));
const rememberedAfter = await page.evaluate(() => ({
  hidden: document.getElementById('card').hidden,
  show: !document.getElementById('cardShow').hidden,
}));
check('mobile → the card stays put away across a reload',
  rememberedBefore.hidden && rememberedBefore.stored === '0'
    && rememberedAfter.hidden && rememberedAfter.show,
  JSON.stringify({ rememberedBefore, rememberedAfter }));

/* The collections dialog is a list to choose from, so on a phone it stays a
   centred card; only the composer docks to the bottom edge, where the keyboard
   is. */
await page.click('#savedBtn');
await page.waitForSelector('#collections[open]');
await new Promise((r) => setTimeout(r, 500));
const sheetPlace = await page.evaluate(() => {
  const sheet = document.querySelector('#collections .sheet');
  const r = sheet.getBoundingClientRect();
  return {
    top: Math.round(r.top), bottom: Math.round(r.bottom),
    left: Math.round(r.left), right: Math.round(r.right),
    vw: window.innerWidth, vh: window.innerHeight,
    radius: getComputedStyle(sheet).borderRadius,
  };
});
check('mobile → the collections sheet is centred',
  Math.abs((sheetPlace.left + sheetPlace.right) / 2 - sheetPlace.vw / 2) <= 2
    && Math.abs((sheetPlace.top + sheetPlace.bottom) / 2 - sheetPlace.vh / 2) <= 2,
  JSON.stringify(sheetPlace));
check('mobile → collections is a card, not a bottom sheet',
  sheetPlace.bottom < sheetPlace.vh - 8, JSON.stringify(sheetPlace));
await page.evaluate(() => document.getElementById('collections').close());
await new Promise((r) => setTimeout(r, 300));

/* 9 — mobile composer */
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await resetBoard();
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
await shot('mobile-composer.png');
const sheetPos = await page.evaluate(() => {
  const r = document.querySelector('#composer .sheet').getBoundingClientRect();
  return { bottom: Math.round(r.bottom), vh: window.innerHeight, width: Math.round(r.width) };
});
check('mobile composer → bottom sheet', Math.abs(sheetPos.bottom - sheetPos.vh) <= 2, `${sheetPos.bottom}/${sheetPos.vh}`);
check('mobile composer → full width', sheetPos.width === 390, String(sheetPos.width));

/* 10 — undo, redo and snap to walls */
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
const twoPins = `${url}#pins=5109,4714,murple,24,One;3100,6200,green,7,Two`;
await page.goto(twoPins, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await new Promise((r) => setTimeout(r, 500));
const historyStart = await page.evaluate(() => ({
  undo: document.getElementById('undoBtn').disabled,
  redo: document.getElementById('redoBtn').disabled,
}));
check('history starts empty on a link', historyStart.undo && historyStart.redo, JSON.stringify(historyStart));

await page.click('#removeBtn');
await page.click('#removeBtn');
await new Promise((r) => setTimeout(r, 400));
const recorded = await page.evaluate(() => ({
  pins: document.querySelectorAll('.pin').length,
  label: document.getElementById('undoBtn').getAttribute('aria-label'),
  disabled: document.getElementById('undoBtn').disabled,
}));
check('removing a pin records an undo step',
  recorded.pins === 1 && !recorded.disabled && /remove/i.test(recorded.label), JSON.stringify(recorded));

await page.click('#undoBtn');
await new Promise((r) => setTimeout(r, 700));
const undone = await page.evaluate(() => ({
  pins: document.querySelectorAll('.pin').length,
  title: document.getElementById('spotTitle').textContent,
  redo: document.getElementById('redoBtn').disabled,
}));
check('undo puts the pin and its selection back', undone.pins === 2 && undone.title === 'Murple 24', JSON.stringify(undone));
check('undo can be redone', !undone.redo, JSON.stringify(undone));

await page.click('#redoBtn');
await new Promise((r) => setTimeout(r, 700));
const redone = await page.evaluate(() => ({
  pins: document.querySelectorAll('.pin').length,
  redo: document.getElementById('redoBtn').disabled,
}));
check('redo re-applies the change', redone.pins === 1 && redone.redo, JSON.stringify(redone));

await page.keyboard.down('Control');
await page.keyboard.press('KeyZ');
await page.keyboard.up('Control');
await new Promise((r) => setTimeout(r, 700));
const keyUndo = await page.evaluate(() => document.querySelectorAll('.pin').length);
check('Ctrl+Z undoes', keyUndo === 2, String(keyUndo));

await page.keyboard.down('Control');
await page.keyboard.down('Shift');
await page.keyboard.press('KeyZ');
await page.keyboard.up('Shift');
await page.keyboard.up('Control');
await new Promise((r) => setTimeout(r, 700));
const keyRedo = await page.evaluate(() => document.querySelectorAll('.pin').length);
check('Ctrl+Shift+Z redoes', keyRedo === 1, String(keyRedo));

await page.click('.pin');
await page.click('#removeBtn');
await page.click('#removeBtn');
await new Promise((r) => setTimeout(r, 400));
const droppedRedo = await page.evaluate(() => document.getElementById('redoBtn').disabled);
check('a fresh change clears the redo pile', droppedRedo);

/* A new link is someone else's board: history would let undo reach across it. */
await page.goto(twoPins, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await new Promise((r) => setTimeout(r, 400));
await page.click('#removeBtn');
await page.click('#removeBtn');
await new Promise((r) => setTimeout(r, 400));
await page.goto(`${url}#pins=5000,5000,blue,1,Shared`, { waitUntil: 'load' });
await new Promise((r) => setTimeout(r, 500));
const crossLink = await page.evaluate(() => document.getElementById('undoBtn').disabled);
check('a pasted link starts with a clean history', crossLink);

/* Ctrl+Z while a note has focus belongs to the text field, not the board. */
await page.goto(`${url}#pins=5109,4714,murple,24,One;3100,6200,green,7,Two`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await new Promise((r) => setTimeout(r, 400));
await page.click('#removeBtn');
await page.click('#removeBtn');
await new Promise((r) => setTimeout(r, 400));
const beforeNote = await page.evaluate(() => location.hash);
await page.click('#editBtn');
const noteSpot = await page.evaluate(() => {
  const r = document.getElementById('stage').getBoundingClientRect();
  return { x: r.x + r.width * 0.4, y: r.y + r.height * 0.5 };
});
await page.mouse.click(noteSpot.x, noteSpot.y);
await page.waitForSelector('#composer[open]');
await new Promise((r) => setTimeout(r, 500));
await page.click('#caption');
await page.keyboard.down('Control');
await page.keyboard.press('KeyZ');
await page.keyboard.up('Control');
await new Promise((r) => setTimeout(r, 300));
const noteUndo = await page.evaluate(() => ({
  hash: location.hash,
  open: document.getElementById('composer').open,
}));
check('Ctrl+Z in a note leaves the board alone', noteUndo.open && noteUndo.hash === beforeNote, JSON.stringify(noteUndo));
await page.keyboard.press('Escape');
await new Promise((r) => setTimeout(r, 300));

/* Snap: on by default, pulls a tap onto a wall, off leaves it where it landed. */
await resetBoard();
await page.goto(url, { waitUntil: 'load' });
await page.evaluate(() => localStorage.removeItem('pinboard.snap.v1'));
await page.reload({ waitUntil: 'load' });
await page.waitForSelector('#dropBtn');
await page.evaluate(() => document.getElementById('dropBtn').click());
await new Promise((r) => setTimeout(r, 400));
const snapbar = await page.evaluate(() => ({
  shown: !document.getElementById('pickbar').hidden,
  snap: !document.getElementById('snapBtn').hidden,
  pressed: document.getElementById('snapBtn').getAttribute('aria-pressed'),
  text: document.getElementById('pickText').textContent,
}));
check('the picking bar offers snap', snapbar.shown && snapbar.snap && snapbar.pressed === 'true', JSON.stringify(snapbar));
check('the prompt says what snap does', /wall/i.test(snapbar.text), snapbar.text);

/* Aim just beside a real wall. The page draws the plan with paths inside
   transformed groups, so rather than re-derive that maths here, use the
   browser's own layout: take a long path's on-screen box and step a few pixels
   off its edge into open floor. Snapping should then pull the tap back onto it. */
const snapTarget = await page.evaluate(() => {
  const stage = document.getElementById('stage').getBoundingClientRect();
  const paths = [...document.querySelectorAll('#plan svg path')]
    .map((p) => ({ p, r: p.getBoundingClientRect() }))
    .filter(({ r }) => r.width > 60 || r.height > 60)
    .sort((a, b) => (b.r.width * b.r.height) - (a.r.width * a.r.height));
  for (const { r } of paths) {
    // step 6px past the right edge of a long horizontal run, or the bottom of a
    // tall vertical one, at its midpoint
    const off = 6;
    const cands = [
      { x: r.right + off, y: r.top + r.height / 2 },
      { x: r.left + r.width / 2, y: r.bottom + off },
    ];
    for (const c of cands) {
      if (c.x > stage.left + 8 && c.x < stage.right - 8 && c.y > stage.top + 8 && c.y < stage.bottom - 8) {
        return c;
      }
    }
  }
  return null;
});
check('the plan offers a wall to aim at', Boolean(snapTarget));

await page.mouse.click(snapTarget.x, snapTarget.y);
await page.waitForSelector('#composer[open]');
await new Promise((r) => setTimeout(r, 500));
const onWall = await page.evaluate(() => ({
  where: document.getElementById('composerWhere').textContent,
  snapped: document.getElementById('composerWhere').classList.contains('is-snapped'),
}));
check('snap reports the tap settling onto a wall', onWall.snapped && /on the wall/i.test(onWall.where), onWall.where);

/* The landing spot previews while the pointer is still down, so a held mouse or
   finger can be aimed before it lifts. */
await page.keyboard.press('Escape');
await new Promise((r) => setTimeout(r, 400));
await page.evaluate(() => document.getElementById('dropBtn').click());
await new Promise((r) => setTimeout(r, 300));
await page.mouse.move(snapTarget.x, snapTarget.y);
await page.mouse.down();
await new Promise((r) => setTimeout(r, 200));
const aiming = await page.evaluate(() => {
  const aim = document.getElementById('aim');
  const r = aim.getBoundingClientRect();
  return {
    hidden: aim.hidden,
    snapped: aim.classList.contains('is-snapped'),
    rawShown: !document.getElementById('aimRaw').hidden,
    width: Math.round(aim.querySelector('.aim__dot').getBoundingClientRect().width),
    left: Math.round(r.left), top: Math.round(r.top),
    lead: parseFloat(getComputedStyle(aim).getPropertyValue('--aim-lead-len')) || 0,
  };
});
check('a held pointer previews the landing spot', !aiming.hidden && aiming.width > 0, JSON.stringify(aiming));
check('the preview marks the snapped point and the press',
  aiming.snapped && aiming.rawShown && aiming.lead > 0, JSON.stringify(aiming));

await page.mouse.move(snapTarget.x + 12, snapTarget.y + 8, { steps: 3 });
await new Promise((r) => setTimeout(r, 150));
const followed = await page.evaluate(() => {
  const r = document.getElementById('aim').getBoundingClientRect();
  return { hidden: document.getElementById('aim').hidden, left: Math.round(r.left), top: Math.round(r.top) };
});
check('the preview follows a held pointer', !followed.hidden && (followed.left !== aiming.left || followed.top !== aiming.top),
  `${aiming.left},${aiming.top} → ${followed.left},${followed.top}`);

/* That move was a pan, so lifting here places nothing — the preview just goes. */
await page.mouse.up();
await new Promise((r) => setTimeout(r, 300));
const afterLift = await page.evaluate(() => document.getElementById('aim').hidden);
check('the preview clears once the pointer lifts', afterLift);
check('a press that panned does not open the composer',
  !(await page.evaluate(() => document.getElementById('composer').open)));

/* A clean press-and-lift still places at the previewed spot. */
await page.evaluate(() => document.getElementById('dropBtn').click());
await new Promise((r) => setTimeout(r, 300));
await page.mouse.click(snapTarget.x, snapTarget.y);
await page.waitForSelector('#composer[open]');
await new Promise((r) => setTimeout(r, 400));
const released = await page.evaluate(() => ({
  where: document.getElementById('composerWhere').textContent,
  snapped: document.getElementById('composerWhere').classList.contains('is-snapped'),
  aimHidden: document.getElementById('aim').hidden,
}));
check('release still opens the composer at the snapped spot', released.snapped, released.where);
check('the preview is gone once the composer opens', released.aimHidden);
await page.keyboard.press('Escape');
await new Promise((r) => setTimeout(r, 400));

/* A drag is a pan, so the preview steps aside rather than pointing at a moving spot. */
await page.evaluate(() => document.getElementById('dropBtn').click());
await new Promise((r) => setTimeout(r, 300));
await page.mouse.move(snapTarget.x, snapTarget.y);
await page.mouse.down();
await page.mouse.move(snapTarget.x + 120, snapTarget.y + 80, { steps: 6 });
await new Promise((r) => setTimeout(r, 150));
const panning = await page.evaluate(() => document.getElementById('aim').hidden);
check('dragging to pan hides the landing preview', panning);
await page.mouse.up();
await new Promise((r) => setTimeout(r, 300));
await page.keyboard.press('Escape');
await new Promise((r) => setTimeout(r, 300));

/* On a device with a cursor the preview needs no press: entering picking shows
   the spot under the resting mouse and hover keeps it up to date. */
await page.evaluate(() => document.getElementById('dropBtn').click());
await page.keyboard.press('Escape');
await new Promise((r) => setTimeout(r, 300));
const spotA = await page.evaluate(() => {
  /* Anchor to the visible viewport rather than the plan: a point derived from
     the stage can fall off-screen on a layout where the card is wider. */
  const vp = document.getElementById('viewport').getBoundingClientRect();
  const stage = document.getElementById('stage').getBoundingClientRect();
  const mx = Math.max(vp.left, stage.left);
  const my = Math.max(vp.top, stage.top);
  const maxX = Math.min(vp.right, stage.right);
  const maxY = Math.min(vp.bottom, stage.bottom);
  return {
    x: Math.round(mx + (maxX - mx) * 0.45),
    y: Math.round(my + (maxY - my) * 0.4),
    span: { x: Math.round((maxX - mx) * 0.2), y: Math.round((maxY - my) * 0.15) },
  };
});
const spotB = { x: spotA.x + spotA.span.x, y: spotA.y - spotA.span.y };
await page.mouse.move(spotA.x, spotA.y);
await new Promise((r) => setTimeout(r, 150));
check('no preview before picking begins',
  await page.evaluate(() => document.getElementById('aim').hidden));

await page.evaluate(() => document.getElementById('dropBtn').click());
await new Promise((r) => setTimeout(r, 250));
const entered = await page.evaluate(() => {
  const a = document.getElementById('aim');
  const r = a.getBoundingClientRect();
  return { hidden: a.hidden, left: Math.round(r.left), top: Math.round(r.top) };
});
check('entering picking previews under the resting cursor', !entered.hidden, JSON.stringify(entered));

await page.mouse.move(spotB.x, spotB.y, { steps: 4 });
await new Promise((r) => setTimeout(r, 250));
const hovered = await page.evaluate(() => {
  const r = document.getElementById('aim').getBoundingClientRect();
  return { hidden: document.getElementById('aim').hidden, left: Math.round(r.left), top: Math.round(r.top) };
});
check('hover moves the preview with no button held',
  !hovered.hidden && (hovered.left !== entered.left || hovered.top !== entered.top),
  `${entered.left},${entered.top} → ${hovered.left},${hovered.top}`);

/* Park the pointer over the page chrome, clear of the plan's box. */
const outside = await page.evaluate(() => {
  const vp = document.getElementById('viewport').getBoundingClientRect();
  return { x: Math.max(1, Math.round(vp.left) - 2), y: Math.max(1, Math.round(vp.top) - 2) };
});
await page.mouse.move(outside.x, outside.y);
await new Promise((r) => setTimeout(r, 250));
check('leaving the plan puts the preview away',
  await page.evaluate(() => document.getElementById('aim').hidden));
await page.keyboard.press('Escape');
await new Promise((r) => setTimeout(r, 300));

await page.evaluate(() => document.getElementById('dropBtn').click());
await new Promise((r) => setTimeout(r, 300));
await page.click('#snapBtn');
await new Promise((r) => setTimeout(r, 200));
const snapOff = await page.evaluate(() => ({
  pressed: document.getElementById('snapBtn').getAttribute('aria-pressed'),
  text: document.getElementById('snapText').textContent,
  stored: localStorage.getItem('pinboard.snap.v1'),
  prompt: document.getElementById('pickText').textContent,
}));
check('snap can be turned off and is remembered',
  /* the prompt stops naming walls, whatever the copy says word for word */
  snapOff.pressed === 'false' && snapOff.stored === '0' && !/wall/i.test(snapOff.prompt),
  JSON.stringify(snapOff));

await page.reload({ waitUntil: 'load' });
await page.waitForSelector('#dropBtn');
const keptOff = await page.evaluate(() => document.getElementById('snapBtn').getAttribute('aria-pressed'));
check('snap stays off after a reload', keptOff === 'false', String(keptOff));

await page.evaluate(() => document.getElementById('dropBtn').click());
await new Promise((r) => setTimeout(r, 400));
await page.mouse.click(snapTarget.x, snapTarget.y);
await page.waitForSelector('#composer[open]');
await new Promise((r) => setTimeout(r, 500));
const freeSpot = await page.evaluate(() => ({
  where: document.getElementById('composerWhere').textContent,
  snapped: document.getElementById('composerWhere').classList.contains('is-snapped'),
}));
check('with snap off the same tap is left as it landed',
  !freeSpot.snapped && /near/i.test(freeSpot.where), freeSpot.where);
await page.keyboard.press('Escape');
await page.evaluate(() => localStorage.removeItem('pinboard.snap.v1'));

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) console.log(failed.map((f) => `  ✗ ${f.name} (${f.detail})`).join('\n'));

await page.close();
await closeBrowser(session);
process.exit(failed.length ? 1 : 0);
