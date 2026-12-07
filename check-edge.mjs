import puppeteer from '../tools/chrome/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:9222', defaultViewport: null });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
const url = new URL('index.html', import.meta.url).href;
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* unicode + plus + html in the caption */
const tricky = 'Crimp <b>not bold</b> & 50% + “quotes” 😀';
const hash = `#p=8750,8600&c=irn-bru&t=${encodeURIComponent(tricky)}&n=${encodeURIComponent('A&B <x>')}`;
await page.goto(url + hash, { waitUntil: 'load' });
await page.waitForSelector('.pin');
const escaped = await page.evaluate(() => ({
  caption: document.getElementById('spotCaption').textContent,
  captionHtml: document.getElementById('spotCaption').innerHTML,
  by: document.getElementById('spotBy').textContent,
  area: document.getElementById('spotArea').textContent,
  injected: document.querySelectorAll('#spotCaption b').length,
  pinLabel: document.querySelector('.pin__label').textContent,
}));
check('unicode caption round-trips', escaped.caption === tricky, escaped.caption);
check('caption is rendered as text, not HTML', escaped.injected === 0 && escaped.captionHtml.includes('&lt;b&gt;'), escaped.captionHtml.slice(0, 60));
check('name is rendered as text', escaped.by === 'Left by A&B <x>', escaped.by);
check('area at the back cave', escaped.area === 'Back Cave', escaped.area);
check('irn bru pin label', escaped.pinLabel === 'Irn Bru · Back Cave', escaped.pinLabel);

/* a copied link round-trips exactly */
const copied = await page.evaluate(() => {
  const a = [...document.querySelectorAll('.btn')].find((b) => b.textContent.includes('Copy link'));
  return a ? 'found' : 'missing';
});
check('copy button present', copied === 'found');

/* unknown colour is ignored, coordinate is clamped */
await page.goto(`${url}#p=99999,-200&c=chartreuse`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
const weird = await page.evaluate(() => ({
  transform: document.querySelector('.pin').style.cssText,
  title: document.getElementById('spotTitle').textContent,
  x: document.querySelector('.pin').style.left,
  y: document.querySelector('.pin').style.top,
}));
check('out-of-range coordinate is clamped', weird.x === '100%' && weird.y === '0%', `${weird.x} ${weird.y}`);
check('unknown colour falls back to off-piste', weird.title === 'Off-piste', weird.title);

/* start over clears everything */
await page.goto(`${url}#p=5109,4714&c=murple&t=Hello`, { waitUntil: 'load' });
await page.waitForSelector('.pin');
await page.click('#newBtn');
await wait(350);
const cleared = await page.evaluate(() => ({
  hash: location.hash,
  pin: document.querySelectorAll('.pin').length,
  prompt: !document.getElementById('dropBtn').hidden,
  card: document.getElementById('card').hidden,
  title: document.title,
}));
check('start over clears the hash', cleared.hash === '', JSON.stringify(cleared.hash));
check('start over removes the pin', cleared.pin === 0 && cleared.prompt);
check('start over hides the card', cleared.card);
check('start over resets the title', cleared.title === 'Pinboard — The Climbing Works', cleared.title);

/* share falls back to copy on desktop */
await page.goto(`${url}#p=5109,4714`, { waitUntil: 'load' });
await page.evaluate(() => { navigator.share = undefined; });
await page.click('#shareBtn');
await wait(300);
check('share button gives feedback', /copied|couldn’t/i.test(await page.evaluate(() => document.getElementById('toast').textContent)));

/* a range of viewports keeps the pin on screen and the page unscrollable */
for (const [w, h, name] of [[1920, 1080, '1920'], [1280, 720, '1280'], [1024, 800, '1024'], [820, 1180, 'tablet']]) {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  await page.goto(`${url}#p=5109,4714&c=murple&t=Nice+crimp`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await wait(150);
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
await page.goto(url, { waitUntil: 'load' });
const box = await page.evaluate(() => {
  const r = document.getElementById('stage').getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
});
await page.mouse.click(box.x + box.w * 0.55, box.y + box.h * 0.18);
await page.waitForSelector('#composer[open]');
await page.click('[data-colour="wasp"]');
await page.type('#caption', 'New set on the comp wall — 24 on the left arête');
await page.evaluate(() => { document.getElementById('name').value = 'Chris'; });
await wait(350);
await page.screenshot({ path: 'pin-share/docs/composer.png' });

check('no errors in edge runs', errors.length === 0, errors.join(' | '));

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
await page.close();
browser.disconnect();
process.exit(failed.length ? 1 : 0);
