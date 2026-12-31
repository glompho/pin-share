/**
 * Sections 7-10: network, the phone layout and composer, undo/redo and snapping.
 *
 * Each suite sets up its own page through h.begin, so it can run alone or in
 * any order.
 */
export async function run(h) {
  const { page, url, resetBoard, shot, cardAction, rowAction, begin, idle, check, errors, requests } = h;

  await begin({ snap: false });

  /* 7 — network + console */
  const nonFile = requests.filter((u) => !u.startsWith('file://') && !u.startsWith('data:') && !u.startsWith('blob:'));
  check('no external requests', nonFile.length === 0, nonFile.join(', '));
  check('no console errors', errors.length === 0, errors.join(' | '));
  const fileShell = await page.evaluate(() => ({
    manifest: Boolean(document.querySelector('link[rel="manifest"]')),
    touch: Boolean(document.querySelector('link[rel="apple-touch-icon"]')),
    controller: 'serviceWorker' in navigator ? Boolean(navigator.serviceWorker.controller) : false,
  }));
  check(
    'file:// stays a single page with no app shell requests',
    !fileShell.manifest &&
      !fileShell.touch &&
      !fileShell.controller &&
      !requests.some((link) => /(?:sw\.js|manifest\.webmanifest|\/icons\/)/.test(link)),
    JSON.stringify(fileShell),
  );

  /* 8 — mobile */
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto(`${url}#pins=5109,4714,murple,24,Nice+crimp`, { waitUntil: 'load' });
  await idle();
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
  check(
    'mobile → card docked to the bottom',
    mobile.cardBottom >= mobile.viewportH - 12,
    `${mobile.cardBottom}/${mobile.viewportH}`,
  );
  check(
    'mobile → the pin is in the visible part of the plan',
    mobile.pinVisible,
    `pin x ${mobile.pinX}, card top ${mobile.cardTop}`,
  );
  check('mobile → no horizontal overflow', mobile.scrollW <= mobile.innerW + 1, `${mobile.scrollW}/${mobile.innerW}`);
  const mobilePanels = await page.evaluate(() => {
    const read = (sel) => {
      const s = getComputedStyle(document.querySelector(sel));
      return [
        s.paddingTop,
        s.paddingRight,
        s.paddingBottom,
        s.paddingLeft,
        s.borderTopWidth,
        s.borderTopStyle,
        s.borderTopColor,
        s.boxShadow,
      ].join('|');
    };
    return { card: read('#card'), note: read('#boardNote'), pickbar: read('#pickbar') };
  });
  check(
    'mobile → floating panels keep one panel style',
    mobilePanels.card === mobilePanels.note && mobilePanels.note === mobilePanels.pickbar,
    JSON.stringify(mobilePanels),
  );
  const modesRight = await page.evaluate(() =>
    Math.round(document.getElementById('pinSizeBtn').getBoundingClientRect().right),
  );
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
  check(
    'mobile → zoom controls move to the top of the screen',
    zoomPosition.top >= 8 && zoomPosition.bottom < zoomPosition.viewportH / 2,
    JSON.stringify(zoomPosition),
  );
  check(
    'mobile → zoom controls are a horizontal row',
    zoomPosition.width > zoomPosition.height,
    JSON.stringify(zoomPosition),
  );
  check('mobile → zoom controls stay inside the screen', zoomPosition.right >= 0, JSON.stringify(zoomPosition));
  check(
    'mobile → zoom controls clear the card',
    zoomPosition.bottom < zoomPosition.cardTop,
    JSON.stringify(zoomPosition),
  );
  const zoomTargets = await page.evaluate(() =>
    [...document.querySelectorAll('.zoom button')].map((button) => {
      const rect = button.getBoundingClientRect();
      return { w: Math.round(rect.width), h: Math.round(rect.height) };
    }),
  );
  check(
    'mobile → zoom buttons reach 44px touch targets',
    zoomTargets.length === 3 && zoomTargets.every((target) => target.w >= 44 && target.h >= 44),
    JSON.stringify(zoomTargets),
  );

  await page.click('#addBtn');
  await idle();
  /* Turn snap on so the prompt is checked in its default state too. */
  await page.click('#snapBtn');
  await idle();
  const readPickingChrome = () =>
    page.evaluate(() => {
      const zoom = document.querySelector('.zoom').getBoundingClientRect();
      const bar = document.getElementById('pickbar').getBoundingClientRect();
      const cancel = document.getElementById('pickCancel').getBoundingClientRect();
      const snap = document.getElementById('snapBtn').getBoundingClientRect();
      const prompt = document.getElementById('pickText').getBoundingClientRect();
      const text = document.getElementById('pickText').textContent;
      const overlap = !(
        bar.left > zoom.right ||
        bar.right < zoom.left ||
        bar.top > zoom.bottom ||
        bar.bottom < zoom.top
      );
      const inside = (child) =>
        child.left >= bar.left && child.right <= bar.right && child.top >= bar.top && child.bottom <= bar.bottom;
      const hit = (button) => {
        const style = getComputedStyle(button, '::before');
        return { w: Math.round(parseFloat(style.width) || 0), h: Math.round(parseFloat(style.height) || 0) };
      };
      return {
        picking: document.body.classList.contains('is-picking'),
        overlap,
        barInside: bar.left >= 0 && bar.right <= window.innerWidth,
        centred: Math.abs((bar.left + bar.right) / 2 - window.innerWidth / 2) <= 1,
        cancelInside: inside(cancel),
        snapInside: inside(snap),
        promptInside: inside(prompt),
        text,
        counts: document.getElementById('snapBtn').getAttribute('aria-pressed') === 'true',
        snapHit: hit(document.getElementById('snapBtn')),
        cancelHit: hit(document.getElementById('pickCancel')),
      };
    });
  const pickingChrome = await readPickingChrome();
  check(
    'mobile → picking bar clears the zoom controls',
    pickingChrome.picking && !pickingChrome.overlap,
    JSON.stringify(pickingChrome),
  );
  check(
    'mobile → the picking prompt is plain and its buttons stay in the bar',
    pickingChrome.counts &&
      pickingChrome.text === 'Tap the plan to place a pin' &&
      !/wall|settle/i.test(pickingChrome.text) &&
      pickingChrome.barInside &&
      pickingChrome.centred &&
      pickingChrome.promptInside &&
      pickingChrome.snapInside &&
      pickingChrome.cancelInside,
    JSON.stringify(pickingChrome),
  );
  check(
    'mobile → the picking bar buttons reach a 44px touch target',
    pickingChrome.snapHit.w >= 44 &&
      pickingChrome.snapHit.h >= 44 &&
      pickingChrome.cancelHit.w >= 44 &&
      pickingChrome.cancelHit.h >= 44,
    JSON.stringify({ snap: pickingChrome.snapHit, cancel: pickingChrome.cancelHit }),
  );
  await page.setViewport({ width: 360, height: 780, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await idle();
  const narrowPicking = await readPickingChrome();
  check(
    'mobile → the picking bar fits a 360px phone',
    narrowPicking.barInside &&
      narrowPicking.centred &&
      narrowPicking.promptInside &&
      narrowPicking.snapInside &&
      narrowPicking.cancelInside &&
      !narrowPicking.overlap,
    JSON.stringify(narrowPicking),
  );
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await idle();
  await page.click('#snapBtn');
  await idle();
  await page.click('#pickCancel');
  await idle();
  await shot('mobile.png');

  await page.click('#zoomFit');
  await idle();
  /* L — the zoom controls only appear once the plan is zoomed in. A wheel zoom
   started from fit peeks them in, then the zoomed state keeps them. */
  await page.evaluate(() => {
    const r = document.getElementById('viewport').getBoundingClientRect();
    window.__wheelAt = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  const wheelAt = await page.evaluate(() => window.__wheelAt);
  await page.mouse.move(wheelAt.x, wheelAt.y);
  await page.mouse.wheel({ deltaY: -300 });
  await idle();
  const zoomedChrome = await page.evaluate(() => {
    const zoom = getComputedStyle(document.querySelector('.zoom'));
    return {
      zoomed: document.body.classList.contains('is-zoomed'),
      opacity: zoom.opacity,
      pointer: zoom.pointerEvents,
    };
  });
  check(
    'mobile → zoom controls return once zoomed in',
    zoomedChrome.zoomed && zoomedChrome.opacity === '1' && zoomedChrome.pointer === 'auto',
    JSON.stringify(zoomedChrome),
  );

  await page.click('#zoomFit');
  await idle();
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

  /* On a phone the card has just two modes: whole at the bottom, or tucked away
   behind its Details icon in the tools row. It opens whole rather than in a
   summary that looks almost the same once expanded. Removing the footer row
   keeps it compact; Delete, Move and Edit sit in the header's menu. */
  const openCard = await page.evaluate(() => {
    const card = document.getElementById('card');
    const menuBtn = document.getElementById('cardMenuBtn');
    const trigger = menuBtn.getBoundingClientRect();
    const targets = [...card.querySelectorAll('.card__headnav button')]
      .filter((el) => !el.hidden && getComputedStyle(el).display !== 'none')
      .map((el) => {
        const hit = getComputedStyle(el, '::before');
        return { id: el.id, w: Math.round(parseFloat(hit.width) || 0), h: Math.round(parseFloat(hit.height) || 0) };
      });
    return {
      hidden: card.hidden,
      height: Math.round(card.getBoundingClientRect().height),
      menuVisible: getComputedStyle(menuBtn).display !== 'none',
      chevron: document.getElementById('cardHide').getAttribute('aria-label'),
      noFooter: !document.querySelector('.card__actions'),
      triggerInHead: Boolean(menuBtn.closest('.card__headnav')),
      triggerSize: { w: Math.round(trigger.width), h: Math.round(trigger.height) },
      bottom: Math.round(document.getElementById('stage').getBoundingClientRect().bottom),
      targets,
    };
  });
  check(
    'mobile → the card opens whole, with pin actions in the header menu',
    !openCard.hidden &&
      openCard.height <= 115 &&
      openCard.menuVisible &&
      openCard.chevron === 'Hide pin details' &&
      openCard.noFooter &&
      openCard.triggerInHead &&
      openCard.triggerSize.w >= 26 &&
      openCard.triggerSize.h >= 26,
    JSON.stringify(openCard),
  );
  check(
    'mobile → card controls reach a 44px touch target',
    openCard.targets.length > 0 && openCard.targets.every((t) => t.w >= 44 && t.h >= 44),
    JSON.stringify(openCard.targets),
  );

  const openBottom = openCard.bottom;
  await page.click('#cardHide');
  await idle();
  const freed = await page.evaluate(() => ({
    card: document.getElementById('card').hidden,
    show: !document.getElementById('cardShow').hidden,
    bottom: Math.round(document.getElementById('stage').getBoundingClientRect().bottom),
  }));
  check(
    'mobile → tucking the card away gives the plan more room',
    freed.card && freed.show && freed.bottom > openBottom + 15,
    `${openBottom} → ${freed.bottom}`,
  );

  const detailsTool = await page.evaluate(() => {
    const show = document.getElementById('cardShow');
    const saved = document.getElementById('savedBtn').getBoundingClientRect();
    const tools = document.querySelector('.map-tools').getBoundingClientRect();
    const rect = show.getBoundingClientRect();
    const span = show.querySelector('span');
    return {
      visible: !show.hidden,
      labelShown: getComputedStyle(span).display !== 'none',
      inTools: Boolean(show.closest('.map-tools')),
      position: getComputedStyle(show).position,
      sameLine: Math.abs(rect.top - saved.top) <= 1 && Math.abs(rect.height - saved.height) <= 1,
      left: Math.round(rect.left),
      toolsLeft: Math.round(tools.left),
      savedRight: Math.round(saved.right),
      toolsRight: Math.round(tools.right),
      vw: window.innerWidth,
      size: { w: Math.round(rect.width), h: Math.round(rect.height) },
      expanded: show.getAttribute('aria-expanded'),
      controls: show.getAttribute('aria-controls'),
      aria: show.getAttribute('aria-label'),
    };
  });
  check(
    'mobile → the tucked card leaves Details at the left of the tools row, others right',
    detailsTool.visible &&
      !detailsTool.labelShown &&
      detailsTool.inTools &&
      detailsTool.position === 'relative' &&
      detailsTool.sameLine &&
      detailsTool.left === detailsTool.toolsLeft &&
      detailsTool.savedRight === detailsTool.toolsRight &&
      detailsTool.left >= 0 &&
      detailsTool.toolsRight <= detailsTool.vw &&
      detailsTool.size.w === 38 &&
      detailsTool.size.h === 38,
    JSON.stringify(detailsTool),
  );
  check(
    'mobile → the icon still says what it does',
    detailsTool.aria === 'Show pin details' && detailsTool.expanded === 'false' && detailsTool.controls === 'card',
    JSON.stringify(detailsTool),
  );

  /* The card and its icon take turns: one of them is always there while a pin is
   selected, and the icon is only the stand-in. */
  await page.click('#cardShow');
  await idle();
  const whileOpen = await page.evaluate(() => ({
    card: !document.getElementById('card').hidden,
    chip: document.getElementById('cardShow').hidden,
    menuVisible: getComputedStyle(document.getElementById('cardMenuBtn')).display !== 'none',
  }));
  check(
    'mobile → the icon steps aside while the card is open',
    whileOpen.card && whileOpen.chip && whileOpen.menuVisible,
    JSON.stringify(whileOpen),
  );

  await page.click('#cardHide');
  await idle();
  const pairWhenAway = await page.evaluate(() => ({
    card: document.getElementById('card').hidden,
    chip: !document.getElementById('cardShow').hidden,
  }));
  check(
    'mobile → away, the card leaves its icon behind',
    pairWhenAway.card && pairWhenAway.chip,
    JSON.stringify(pairWhenAway),
  );

  const toolbar = await page.evaluate(() => {
    const rect = document.querySelector('.map-tools').getBoundingClientRect();
    const centres = ['pinSizeBtn', 'addBtn', 'labelsBtn', 'savedBtn', 'cardShow']
      .map((id) => document.getElementById(id).getBoundingClientRect())
      .map((r) => r.top + r.height / 2);
    const targets = [...document.querySelectorAll('.map-tools .map-tool')]
      .filter((el) => !el.hidden && getComputedStyle(el).display !== 'none')
      .map((el) => {
        const hit = getComputedStyle(el, '::before');
        return {
          id: el.id,
          w: Math.round(parseFloat(hit.width) || 0),
          h: Math.round(parseFloat(hit.height) || 0),
        };
      });
    return {
      height: Math.round(rect.height),
      left: Math.round(rect.left),
      right: Math.round(rect.right),
      vw: window.innerWidth,
      rowSpread: Math.round(Math.max(...centres) - Math.min(...centres)),
      targets,
    };
  });
  check(
    'mobile → all the bottom controls share one line',
    toolbar.height <= 44 && toolbar.rowSpread <= 4 && toolbar.left >= 0 && toolbar.right <= toolbar.vw,
    JSON.stringify(toolbar),
  );
  check(
    'mobile → the tools row buttons reach a 44px touch target',
    toolbar.targets.length >= 6 && toolbar.targets.every((target) => target.w >= 44 && target.h >= 44),
    JSON.stringify(toolbar.targets),
  );

  /* The labelled Details button must not cost the row its single line, even on a
   narrow phone. */
  await page.setViewport({ width: 360, height: 780, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await idle();
  const narrow = await page.evaluate(() => {
    const rect = document.querySelector('.map-tools').getBoundingClientRect();
    const rows = new Set(
      [...document.querySelectorAll('.map-tools > *')]
        .filter((el) => !el.hidden && !['absolute', 'fixed'].includes(getComputedStyle(el).position))
        .map((el) => Math.round(el.getBoundingClientRect().top)),
    );
    const chip = document.getElementById('cardShow');
    const span = chip.querySelector('span');
    const chipRect = chip.getBoundingClientRect();
    const savedTop = Math.round(document.getElementById('savedBtn').getBoundingClientRect().top);
    const targets = [...document.querySelectorAll('.map-tools .map-tool')]
      .filter((el) => !el.hidden && getComputedStyle(el).display !== 'none')
      .map((el) => {
        const hit = getComputedStyle(el, '::before');
        return {
          id: el.id,
          w: Math.round(parseFloat(hit.width) || 0),
          h: Math.round(parseFloat(hit.height) || 0),
        };
      });
    return {
      rows: rows.size,
      height: Math.round(rect.height),
      left: Math.round(rect.left),
      right: Math.round(rect.right),
      vw: window.innerWidth,
      targets,
      chip: {
        left: Math.round(chipRect.left),
        right: Math.round(chipRect.right),
        top: Math.round(chipRect.top),
        savedTop,
        savedRight: Math.round(document.getElementById('savedBtn').getBoundingClientRect().right),
        size: Math.round(chipRect.width),
        label: getComputedStyle(span).display !== 'none',
        position: getComputedStyle(chip).position,
      },
    };
  });
  check(
    'mobile → the controls still share one line at 360px',
    narrow.rows === 1 && narrow.height <= 40 && narrow.left >= 0 && narrow.right <= narrow.vw,
    JSON.stringify(narrow),
  );
  check(
    'mobile → the details icon shares the narrow row at the left',
    narrow.chip.position === 'relative' &&
      narrow.chip.size === 36 &&
      narrow.chip.top === narrow.chip.savedTop &&
      narrow.chip.left === narrow.left &&
      narrow.chip.savedRight === narrow.right &&
      !narrow.chip.label,
    JSON.stringify(narrow.chip),
  );
  check(
    'mobile → the tools row buttons reach a 44px touch target at 360px',
    narrow.targets.length >= 6 && narrow.targets.every((target) => target.w >= 44 && target.h >= 44),
    JSON.stringify(narrow.targets),
  );

  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await idle();

  await page.click('#cardShow');
  await idle();
  const backToFit = await page.evaluate(() => {
    const card = document.getElementById('card');
    return {
      card: !card.hidden,
      menuVisible: getComputedStyle(document.getElementById('cardMenuBtn')).display !== 'none',
      bottom: Math.round(document.getElementById('stage').getBoundingClientRect().bottom),
    };
  });
  check(
    'mobile → details brings the whole card back',
    backToFit.card && backToFit.menuVisible && Math.abs(backToFit.bottom - openBottom) <= 2,
    `${openBottom} → ${backToFit.bottom}`,
  );

  /* Whether the card was left alone survives a reload, like the snap choice. */
  await page.click('#cardHide');
  await idle();
  const rememberedBefore = await page.evaluate(() => ({
    hidden: document.getElementById('card').hidden,
    stored: localStorage.getItem('pinboard.card.v1'),
  }));
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  const rememberedAfter = await page.evaluate(() => ({
    hidden: document.getElementById('card').hidden,
    show: !document.getElementById('cardShow').hidden,
  }));
  check(
    'mobile → the card stays put away across a reload',
    rememberedBefore.hidden && rememberedBefore.stored === '0' && rememberedAfter.hidden && rememberedAfter.show,
    JSON.stringify({ rememberedBefore, rememberedAfter }),
  );

  /* Tidy appears only with full pins, as the first tool in the phone row so it
   grows to the left without shifting the other controls. */
  await page.goto(`${url}#pins=5109,4714,murple,24,One;3100,6200,green,7,Two`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  const mobileRailState = () =>
    page.evaluate(() => {
      const tools = document.querySelector('.map-tools');
      const tidy = document.getElementById('tidyBtn');
      const ids = ['pinSizeBtn', 'addBtn', 'labelsBtn', 'undoBtn', 'redoBtn', 'savedBtn'];
      const rows = new Set(
        [...tools.children]
          .filter((el) => !el.hidden && !['absolute', 'fixed'].includes(getComputedStyle(el).position))
          .map((el) => Math.round(el.getBoundingClientRect().top)),
      );
      return {
        tidyShown: !tidy.hidden,
        tidyFirst: tools.firstElementChild === tidy,
        rows: rows.size,
        positions: ids.map((id) => {
          const r = document.getElementById(id).getBoundingClientRect();
          return `${Math.round(r.right)},${Math.round(r.top)}`;
        }),
        tidyLeft: Math.round(tidy.getBoundingClientRect().left),
        pinSizeLeft: Math.round(document.getElementById('pinSizeBtn').getBoundingClientRect().left),
      };
    });
  const mobileFullRail = await mobileRailState();
  check(
    'mobile → full pins show Tidy first in the row on one line',
    mobileFullRail.tidyShown &&
      mobileFullRail.tidyFirst &&
      mobileFullRail.rows === 1 &&
      mobileFullRail.tidyLeft < mobileFullRail.pinSizeLeft,
    JSON.stringify(mobileFullRail),
  );
  await page.click('#pinSizeBtn');
  await idle();
  const mobileSeparateRail = await mobileRailState();
  check(
    'mobile → separate full pins keep Tidy without moving the row',
    mobileSeparateRail.tidyShown &&
      JSON.stringify(mobileSeparateRail.positions) === JSON.stringify(mobileFullRail.positions),
    JSON.stringify({ mobileFullRail, mobileSeparateRail }),
  );
  await page.click('#pinSizeBtn');
  await idle();
  const mobileDotRail = await mobileRailState();
  check(
    'mobile → dots hide Tidy without moving the row',
    !mobileDotRail.tidyShown && JSON.stringify(mobileDotRail.positions) === JSON.stringify(mobileFullRail.positions),
    JSON.stringify({ mobileFullRail, mobileDotRail }),
  );
  await page.click('#pinSizeBtn');
  await idle();
  const mobileTinyRail = await mobileRailState();
  check(
    'mobile → tiny pins hide Tidy without moving the row',
    !mobileTinyRail.tidyShown && JSON.stringify(mobileTinyRail.positions) === JSON.stringify(mobileFullRail.positions),
    JSON.stringify({ mobileFullRail, mobileTinyRail }),
  );
  await page.click('#pinSizeBtn');
  await idle();
  const mobileRestoredRail = await mobileRailState();
  check(
    'mobile → full pins bring Tidy back in the same spot',
    mobileRestoredRail.tidyShown &&
      JSON.stringify(mobileRestoredRail.positions) === JSON.stringify(mobileFullRail.positions),
    JSON.stringify({ mobileFullRail, mobileRestoredRail }),
  );

  /* The confirmation toast must stay out of the bottom controls. */
  await page.click('#tidyBtn');
  await idle();
  const tidyToast = await page.evaluate(() => {
    const rect = document.getElementById('toast').getBoundingClientRect();
    const tools = document.querySelector('.map-tools').getBoundingClientRect();
    const card = document.getElementById('card').getBoundingClientRect();
    const zoom = document.querySelector('.zoom').getBoundingClientRect();
    const overlaps = (a, b) => !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
    return {
      shown: document.getElementById('toast').classList.contains('is-on'),
      text: document.getElementById('toastText').textContent,
      top: Math.round(rect.top),
      bottom: Math.round(rect.bottom),
      left: Math.round(rect.left),
      right: Math.round(rect.right),
      vh: window.innerHeight,
      vw: window.innerWidth,
      clearsTools: !overlaps(rect, tools),
      clearsCard: !overlaps(rect, card),
      clearsZoom: !overlaps(rect, zoom),
    };
  });
  check(
    'mobile → the toast sits at the top and clears the controls',
    tidyToast.shown &&
      /tidied/i.test(tidyToast.text) &&
      tidyToast.top < tidyToast.vh / 2 &&
      tidyToast.left >= 0 &&
      tidyToast.right <= tidyToast.vw &&
      tidyToast.clearsTools &&
      tidyToast.clearsCard &&
      tidyToast.clearsZoom,
    JSON.stringify(tidyToast),
  );

  /* Undo in a delete toast must be easy to hit with a thumb. */
  if (await page.evaluate(() => document.getElementById('card').hidden)) {
    await page.click('#cardShow');
    await idle();
  }
  await cardAction(page, 'deleteBtn');
  await cardAction(page, 'deleteBtn');
  await idle();
  const undoHit = await page.evaluate(() => {
    const btn = document.getElementById('toastAction');
    const hit = getComputedStyle(btn, '::before');
    const rect = btn.getBoundingClientRect();
    return {
      shown: !btn.hidden && /undo/i.test(btn.textContent),
      w: Math.round(parseFloat(hit.width) || 0),
      h: Math.round(parseFloat(hit.height) || 0),
      btnW: Math.round(rect.width),
      btnH: Math.round(rect.height),
      pins: document.querySelectorAll('.pin').length,
    };
  });
  check(
    'mobile → the toast Undo has a 44px touch target',
    undoHit.shown && undoHit.w >= 44 && undoHit.h >= 44 && undoHit.pins === 1,
    JSON.stringify(undoHit),
  );
  await page.click('#toastAction');
  await idle();
  const undoRestored = await page.evaluate(() => document.querySelectorAll('.pin').length);
  check('mobile → tapping the toast Undo puts the pin back', undoRestored === 2, String(undoRestored));

  /* Done ticks live in the problems list on a phone too; the whole tick and
     Clear done button should be thumb-sized, not the compact desktop squares. */
  await page.click('#problemsBtn');
  await idle();
  await page.click('#problemList .problem:first-child .problem__check');
  await idle();
  const doneTouch = await page.evaluate(() => {
    const box = (el) => {
      const r = el.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height) };
    };
    const donePin = document.querySelector('.pin.is-done');
    const tick = donePin?.querySelector('.pin__tick');
    const bubble = donePin?.querySelector('.pin__bubble');
    return {
      check: box(document.querySelector('#problemList .problem__check')),
      open: box(document.querySelector('#problemList .problem__open')),
      clear: box(document.getElementById('clearDoneBtn')),
      sort: box(document.getElementById('problemSort')),
      hide: box(document.getElementById('hideDoneBtn')),
      filter: box(document.querySelector('#circuitFilter .filter-chip')),
      done: document.querySelectorAll('#problemList .problem.is-done').length,
      progressShown: getComputedStyle(document.getElementById('problemProgress')).display !== 'none',
      tickInside: Boolean(tick && bubble?.contains(tick)),
      tickWidth: tick ? getComputedStyle(tick).width : '',
    };
  });
  check(
    'mobile → the problems-list controls reach a 44px touch target',
    doneTouch.check.w >= 44 &&
      doneTouch.check.h >= 44 &&
      doneTouch.open.h >= 44 &&
      doneTouch.clear.w >= 44 &&
      doneTouch.clear.h >= 44 &&
      doneTouch.sort.w >= 44 &&
      doneTouch.sort.h >= 44 &&
      doneTouch.hide.w >= 44 &&
      doneTouch.hide.h >= 44 &&
      doneTouch.filter.w >= 44 &&
      doneTouch.filter.h >= 44 &&
      doneTouch.done === 1 &&
      doneTouch.progressShown &&
      doneTouch.tickInside &&
      doneTouch.tickWidth === '13px',
    JSON.stringify(doneTouch),
  );
  await page.click('#clearDoneBtn');
  await idle();
  await page.click('#clearDoneBtn');
  await idle();
  await page.click('#problemsBtn');
  await idle();

  /* The collections dialog is a list to choose from, so on a phone it stays a
   centred card; only the composer docks to the bottom edge, where the keyboard
   is. */
  await page.click('#savedBtn');
  await page.waitForSelector('#collections[open]');
  await idle();
  const sheetPlace = await page.evaluate(() => {
    const sheet = document.querySelector('#collections .sheet');
    const r = sheet.getBoundingClientRect();
    return {
      top: Math.round(r.top),
      bottom: Math.round(r.bottom),
      left: Math.round(r.left),
      right: Math.round(r.right),
      vw: window.innerWidth,
      vh: window.innerHeight,
      radius: getComputedStyle(sheet).borderRadius,
    };
  });
  check(
    'mobile → the collections sheet is centred',
    Math.abs((sheetPlace.left + sheetPlace.right) / 2 - sheetPlace.vw / 2) <= 2 &&
      Math.abs((sheetPlace.top + sheetPlace.bottom) / 2 - sheetPlace.vh / 2) <= 2,
    JSON.stringify(sheetPlace),
  );
  check(
    'mobile → collections is a card, not a bottom sheet',
    sheetPlace.bottom < sheetPlace.vh - 8,
    JSON.stringify(sheetPlace),
  );
  await rowAction(page, '.collec.is-current', 'collec__share');
  await page.waitForSelector('#shareCard[open]');
  await idle();
  const sharePlace = await page.evaluate(() => {
    const sheet = document.querySelector('#shareCard .sheet');
    const r = sheet.getBoundingClientRect();
    const targets = [
      ...document.querySelectorAll(
        '#shareCard .share-tab, #shareCard .share-notes__opt, #shareCard .share-circuit-chip, #shareCard .share-go-btn, #shareCard .share-print-btn',
      ),
    ].map((button) => {
      const hit = getComputedStyle(button, '::before');
      const rect = button.getBoundingClientRect();
      const pseudo = hit.content && hit.content !== 'none' ? parseFloat(hit.width) || 0 : 0;
      return {
        w: Math.round(pseudo || rect.width),
        h: Math.round(pseudo || rect.height),
      };
    });
    return {
      top: Math.round(r.top),
      bottom: Math.round(r.bottom),
      left: Math.round(r.left),
      right: Math.round(r.right),
      vw: window.innerWidth,
      vh: window.innerHeight,
      targets,
    };
  });
  check(
    'mobile → the share card is centred inside the screen',
    Math.abs((sharePlace.left + sharePlace.right) / 2 - sharePlace.vw / 2) <= 2 &&
      Math.abs((sharePlace.top + sharePlace.bottom) / 2 - sharePlace.vh / 2) <= 2 &&
      sharePlace.left >= 0 &&
      sharePlace.right <= sharePlace.vw,
    JSON.stringify(sharePlace),
  );
  check(
    'mobile → the share card controls reach a 44px touch target',
    sharePlace.targets.length === 9 && sharePlace.targets.every((target) => target.w >= 44 && target.h >= 44),
    JSON.stringify(sharePlace.targets),
  );
  await page.click('#shareCard [data-share-close]');
  await idle();
  await page.evaluate(() => document.getElementById('collections').close());
  await idle();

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
  /* Wait for the opened composer to be laid out as a bottom sheet before
     asserting it stayed open and measuring it. */
  await page.waitForFunction(() => {
    const dialog = document.getElementById('composer');
    if (!dialog.open) return false;
    const sheet = dialog.querySelector('.sheet').getBoundingClientRect();
    return Math.abs(sheet.bottom - window.innerHeight) <= 2 && Math.round(sheet.width) === window.innerWidth;
  });
  const stillOpen = await page.evaluate(() => document.getElementById('composer').open);
  check('mobile tap → composer stays open', stillOpen);
  await shot('mobile-composer.png');
  const sheetPos = await page.evaluate(() => {
    const r = document.querySelector('#composer .sheet').getBoundingClientRect();
    return { bottom: Math.round(r.bottom), vh: window.innerHeight, width: Math.round(r.width) };
  });
  check(
    'mobile composer → bottom sheet',
    Math.abs(sheetPos.bottom - sheetPos.vh) <= 2,
    `${sheetPos.bottom}/${sheetPos.vh}`,
  );
  check('mobile composer → full width', sheetPos.width === 390, String(sheetPos.width));

  /* 10 — undo, redo and snap to walls */
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  const twoPins = `${url}#pins=5109,4714,murple,24,One;3100,6200,green,7,Two`;
  await page.goto(twoPins, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  const historyStart = await page.evaluate(() => ({
    undo: document.getElementById('undoBtn').disabled,
    redo: document.getElementById('redoBtn').disabled,
  }));
  check('history starts empty on a link', historyStart.undo && historyStart.redo, JSON.stringify(historyStart));

  await cardAction(page, 'deleteBtn');
  await cardAction(page, 'deleteBtn');
  await idle();
  const recorded = await page.evaluate(() => ({
    pins: document.querySelectorAll('.pin').length,
    label: document.getElementById('undoBtn').getAttribute('aria-label'),
    disabled: document.getElementById('undoBtn').disabled,
  }));
  check(
    'deleting a pin records an undo step',
    recorded.pins === 1 && !recorded.disabled && /delete/i.test(recorded.label),
    JSON.stringify(recorded),
  );

  await page.click('#undoBtn');
  await idle();
  const undone = await page.evaluate(() => ({
    pins: document.querySelectorAll('.pin').length,
    title: document.getElementById('spotTitle').textContent,
    redo: document.getElementById('redoBtn').disabled,
  }));
  check(
    'undo puts the pin and its selection back',
    undone.pins === 2 && undone.title === 'Murple 24',
    JSON.stringify(undone),
  );
  check('undo can be redone', !undone.redo, JSON.stringify(undone));

  await page.click('#redoBtn');
  await idle();
  const redone = await page.evaluate(() => ({
    pins: document.querySelectorAll('.pin').length,
    redo: document.getElementById('redoBtn').disabled,
  }));
  check('redo re-applies the change', redone.pins === 1 && redone.redo, JSON.stringify(redone));

  await page.keyboard.down('Control');
  await page.keyboard.press('KeyZ');
  await page.keyboard.up('Control');
  await idle();
  const keyUndo = await page.evaluate(() => document.querySelectorAll('.pin').length);
  check('Ctrl+Z undoes', keyUndo === 2, String(keyUndo));

  await page.keyboard.down('Control');
  await page.keyboard.down('Shift');
  await page.keyboard.press('KeyZ');
  await page.keyboard.up('Shift');
  await page.keyboard.up('Control');
  await idle();
  const keyRedo = await page.evaluate(() => document.querySelectorAll('.pin').length);
  check('Ctrl+Shift+Z redoes', keyRedo === 1, String(keyRedo));

  await page.click('.pin');
  await cardAction(page, 'deleteBtn');
  await cardAction(page, 'deleteBtn');
  await idle();
  const droppedRedo = await page.evaluate(() => document.getElementById('redoBtn').disabled);
  check('a fresh change clears the redo pile', droppedRedo);

  /* A new link is someone else's board: history would let undo reach across it. */
  await page.goto(twoPins, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  await cardAction(page, 'deleteBtn');
  await cardAction(page, 'deleteBtn');
  await idle();
  await page.goto(`${url}#pins=5000,5000,blue,1,Shared`, { waitUntil: 'load' });
  await idle();
  const crossLink = await page.evaluate(() => document.getElementById('undoBtn').disabled);
  check('a pasted link starts with a clean history', crossLink);

  /* Ctrl+Z while a note has focus belongs to the text field, not the board. */
  await page.goto(`${url}#pins=5109,4714,murple,24,One;3100,6200,green,7,Two`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  await cardAction(page, 'deleteBtn');
  await cardAction(page, 'deleteBtn');
  await idle();
  const beforeNote = await page.evaluate(() => location.hash);
  await cardAction(page, 'editBtn');
  await page.waitForSelector('#composer[open]');
  await idle();
  await page.click('#caption');
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyZ');
  await page.keyboard.up('Control');
  await idle();
  const noteUndo = await page.evaluate(() => ({
    hash: location.hash,
    open: document.getElementById('composer').open,
  }));
  check(
    'Ctrl+Z in a note leaves the board alone',
    noteUndo.open && noteUndo.hash === beforeNote,
    JSON.stringify(noteUndo),
  );
  await page.keyboard.press('Escape');
  await idle();

  /* Snap: on by default, pulls a tap onto a wall, off leaves it where it landed. */
  await resetBoard();
  await page.goto(url, { waitUntil: 'load' });
  await page.evaluate(() => localStorage.removeItem('pinboard.snap.v1'));
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#dropBtn');
  await page.evaluate(() => document.getElementById('dropBtn').click());
  await idle();
  const snapbar = await page.evaluate(() => ({
    shown: !document.getElementById('pickbar').hidden,
    snap: !document.getElementById('snapBtn').hidden,
    pressed: document.getElementById('snapBtn').getAttribute('aria-pressed'),
    text: document.getElementById('pickText').textContent,
  }));
  check(
    'the picking bar offers snap',
    snapbar.shown && snapbar.snap && snapbar.pressed === 'true',
    JSON.stringify(snapbar),
  );
  check(
    'the prompt stays plain when snap is on',
    snapbar.text === 'Tap the plan to place a pin' && !/wall|settle/i.test(snapbar.text),
    snapbar.text,
  );

  /* Aim just beside a real wall. The page draws the plan with paths inside
   transformed groups, so rather than re-derive that maths here, use the
   browser's own layout: take a long path's on-screen box and step a few pixels
   off its edge into open floor. Snapping should then pull the tap back onto it. */
  const snapTarget = await page.evaluate(() => {
    const stage = document.getElementById('stage').getBoundingClientRect();
    const paths = [...document.querySelectorAll('#plan svg path')]
      .map((p) => ({ p, r: p.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 60 || r.height > 60)
      .sort((a, b) => b.r.width * b.r.height - a.r.width * a.r.height);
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
  await idle();
  const onWall = await page.evaluate(() => ({
    where: document.getElementById('composerWhere').textContent,
    snapped: document.getElementById('composerWhere').classList.contains('is-snapped'),
  }));
  check('snap reports the tap settling onto a wall', onWall.snapped && /on the wall/i.test(onWall.where), onWall.where);

  /* The landing spot previews while the pointer is still down, so a held mouse or
   finger can be aimed before it lifts. */
  await page.keyboard.press('Escape');
  await idle();
  await page.evaluate(() => document.getElementById('dropBtn').click());
  await idle();
  await page.mouse.move(snapTarget.x, snapTarget.y);
  await page.mouse.down();
  await idle();
  const aiming = await page.evaluate(() => {
    const aim = document.getElementById('aim');
    const r = aim.getBoundingClientRect();
    return {
      hidden: aim.hidden,
      snapped: aim.classList.contains('is-snapped'),
      rawShown: !document.getElementById('aimRaw').hidden,
      width: Math.round(aim.querySelector('.aim__dot').getBoundingClientRect().width),
      left: Math.round(r.left),
      top: Math.round(r.top),
      lead: parseFloat(getComputedStyle(aim).getPropertyValue('--aim-lead-len')) || 0,
      wallShown: !document.getElementById('pickWall').hidden,
      wallText: document.getElementById('pickWall').textContent,
    };
  });
  check('a held pointer previews the landing spot', !aiming.hidden && aiming.width > 0, JSON.stringify(aiming));
  check(
    'the preview marks the snapped point and the press',
    aiming.snapped && aiming.rawShown && aiming.lead > 0,
    JSON.stringify(aiming),
  );
  check(
    'the picking bar names the wall being aimed at live',
    aiming.wallShown &&
      /^Aiming at [A-Z]/.test(aiming.wallText) &&
      !/toilets|front desk|circuits|sofas/i.test(aiming.wallText),
    JSON.stringify({ wallShown: aiming.wallShown, wallText: aiming.wallText }),
  );

  await page.mouse.move(snapTarget.x + 12, snapTarget.y + 8, { steps: 3 });
  await idle();
  const followed = await page.evaluate(() => {
    const r = document.getElementById('aim').getBoundingClientRect();
    return { hidden: document.getElementById('aim').hidden, left: Math.round(r.left), top: Math.round(r.top) };
  });
  check(
    'the preview follows a held pointer',
    !followed.hidden && (followed.left !== aiming.left || followed.top !== aiming.top),
    `${aiming.left},${aiming.top} → ${followed.left},${followed.top}`,
  );

  /* That move was a pan, so lifting here places nothing — the preview just goes. */
  await page.mouse.up();
  await idle();
  const afterLift = await page.evaluate(() => document.getElementById('aim').hidden);
  check('the preview clears once the pointer lifts', afterLift);
  check(
    'a press that panned does not open the composer',
    !(await page.evaluate(() => document.getElementById('composer').open)),
  );

  /* A clean press-and-lift still places at the previewed spot. */
  await page.evaluate(() => document.getElementById('dropBtn').click());
  await idle();
  await page.mouse.click(snapTarget.x, snapTarget.y);
  await page.waitForSelector('#composer[open]');
  await idle();
  const released = await page.evaluate(() => ({
    where: document.getElementById('composerWhere').textContent,
    snapped: document.getElementById('composerWhere').classList.contains('is-snapped'),
    aimHidden: document.getElementById('aim').hidden,
    wallHidden: document.getElementById('pickWall').hidden,
  }));
  check('release still opens the composer at the snapped spot', released.snapped, released.where);
  check(
    'the composer names the same wall the live aiming label showed',
    released.where === `on the wall at ${aiming.wallText.replace(/^Aiming at /, '')}`,
    `${released.where} vs ${aiming.wallText}`,
  );
  check('the preview is gone once the composer opens', released.aimHidden && released.wallHidden);
  await page.click('#savePin');
  await idle();
  const savedPinLabel = await page.evaluate(() => document.querySelector('.pin')?.getAttribute('aria-label') || '');
  await page.click('.pin');
  await idle();
  const savedSnap = await page.evaluate(() => ({
    area: document.getElementById('spotArea').textContent,
    toast: document.getElementById('toastText').textContent,
  }));
  const wallName = released.where.replace(/^on the wall at /, '');
  check(
    'the saved pin, card and toast use the same region name as live aiming',
    savedPinLabel.includes(`pin at ${wallName}`) &&
      savedSnap.area === wallName &&
      savedSnap.toast === `${wallName} pinned`,
    JSON.stringify({ wallName, savedPinLabel, savedSnap }),
  );
  await page.click('#undoBtn');
  await idle();

  /* A drag is a pan, so the preview steps aside rather than pointing at a moving spot. */
  await page.evaluate(() => document.getElementById('dropBtn').click());
  await idle();
  await page.mouse.move(snapTarget.x, snapTarget.y);
  await page.mouse.down();
  await page.mouse.move(snapTarget.x + 120, snapTarget.y + 80, { steps: 6 });
  await idle();
  const panning = await page.evaluate(() => document.getElementById('aim').hidden);
  check('dragging to pan hides the landing preview', panning);
  await page.mouse.up();
  await idle();
  await page.keyboard.press('Escape');
  await idle();

  /* On a device with a cursor the preview needs no press: entering picking shows
   the spot under the resting mouse and hover keeps it up to date. */
  await page.evaluate(() => document.getElementById('dropBtn').click());
  await page.keyboard.press('Escape');
  await idle();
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
  await idle();
  check('no preview before picking begins', await page.evaluate(() => document.getElementById('aim').hidden));

  await page.evaluate(() => document.getElementById('dropBtn').click());
  await idle();
  const entered = await page.evaluate(() => {
    const a = document.getElementById('aim');
    const r = a.getBoundingClientRect();
    return { hidden: a.hidden, left: Math.round(r.left), top: Math.round(r.top) };
  });
  check('entering picking previews under the resting cursor', !entered.hidden, JSON.stringify(entered));

  await page.mouse.move(spotB.x, spotB.y, { steps: 4 });
  await idle();
  const hovered = await page.evaluate(() => {
    const r = document.getElementById('aim').getBoundingClientRect();
    return { hidden: document.getElementById('aim').hidden, left: Math.round(r.left), top: Math.round(r.top) };
  });
  check(
    'hover moves the preview with no button held',
    !hovered.hidden && (hovered.left !== entered.left || hovered.top !== entered.top),
    `${entered.left},${entered.top} → ${hovered.left},${hovered.top}`,
  );

  /* Park the pointer over the page chrome, clear of the plan's box. */
  const outside = await page.evaluate(() => {
    const vp = document.getElementById('viewport').getBoundingClientRect();
    return { x: Math.max(1, Math.round(vp.left) - 2), y: Math.max(1, Math.round(vp.top) - 2) };
  });
  await page.mouse.move(outside.x, outside.y);
  await idle();
  check('leaving the plan puts the preview away', await page.evaluate(() => document.getElementById('aim').hidden));
  await page.keyboard.press('Escape');
  await idle();

  await page.evaluate(() => document.getElementById('dropBtn').click());
  await idle();
  await page.click('#snapBtn');
  await idle();
  const snapOff = await page.evaluate(() => ({
    pressed: document.getElementById('snapBtn').getAttribute('aria-pressed'),
    text: document.getElementById('snapText').textContent,
    stored: localStorage.getItem('pinboard.snap.v1'),
    prompt: document.getElementById('pickText').textContent,
  }));
  check(
    'snap can be turned off and is remembered',
    snapOff.pressed === 'false' &&
      snapOff.stored === '0' &&
      snapOff.prompt === 'Tap the plan to place a pin' &&
      !/wall|settle/i.test(snapOff.prompt),
    JSON.stringify(snapOff),
  );

  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#dropBtn');
  const keptOff = await page.evaluate(() => document.getElementById('snapBtn').getAttribute('aria-pressed'));
  check('snap stays off after a reload', keptOff === 'false', String(keptOff));

  await page.evaluate(() => document.getElementById('dropBtn').click());
  await idle();
  await page.mouse.click(snapTarget.x, snapTarget.y);
  await page.waitForSelector('#composer[open]');
  await idle();
  const freeSpot = await page.evaluate(() => ({
    where: document.getElementById('composerWhere').textContent,
    snapped: document.getElementById('composerWhere').classList.contains('is-snapped'),
  }));
  check(
    'with snap off the same tap is left as it landed',
    !freeSpot.snapped && /near/i.test(freeSpot.where),
    freeSpot.where,
  );
  await page.keyboard.press('Escape');
  await page.evaluate(() => localStorage.removeItem('pinboard.snap.v1'));

  /* 11 — safe-area insets keep sheets and the composer off landscape notches */
  const cdp = await page.createCDPSession();
  const setSafeArea = (insets) => cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });
  const tapPlan = async () => {
    const box = await page.evaluate(() => {
      const r = document.getElementById('stage').getBoundingClientRect();
      return { x: r.x + r.width * 0.5, y: r.y + r.height * 0.3 };
    });
    await page.touchscreen.tap(box.x, box.y);
    await page.waitForSelector('#composer[open]');
    await idle();
  };

  await setSafeArea({ top: 0, left: 44, right: 0, bottom: 21 });
  await page.setViewport({ width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await resetBoard();
  await page.goto(`${url}#pins=5109,4714,murple,24,Nice+crimp`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  await page.click('#zoomFit');
  await idle();
  const safeFit = await page.evaluate(() => {
    const r = document.getElementById('stage').getBoundingClientRect();
    const card = document.getElementById('card').getBoundingClientRect();
    return {
      centreX: Math.round((r.left + r.right) / 2),
      left: Math.round(r.left),
      right: Math.round(r.right),
      top: Math.round(r.top),
      bottom: Math.round(r.bottom),
      cardTop: Math.round(card.top),
      vw: window.innerWidth,
      vh: window.innerHeight,
    };
  });
  check(
    'safe area → the fitted plan is centred inside the landscape safe area',
    Math.abs(safeFit.centreX - (44 + 12 + safeFit.vw - 12) / 2) <= 1 &&
      safeFit.left >= 44 + 12 - 1 &&
      safeFit.right <= safeFit.vw - 12 + 1 &&
      safeFit.top >= 14 - 1 &&
      safeFit.bottom <= safeFit.vh - 21 &&
      safeFit.bottom <= safeFit.cardTop + 1,
    JSON.stringify(safeFit),
  );
  await resetBoard();
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('#dropBtn');
  await page.evaluate(() => document.getElementById('dropBtn').click());
  await idle();
  await tapPlan();
  const marginNote = await page.evaluate(() => {
    const r = document.querySelector('#composer .sheet').getBoundingClientRect();
    return {
      left: Math.round(r.left),
      right: Math.round(r.right),
      bottom: Math.round(r.bottom),
      vw: window.innerWidth,
      vh: window.innerHeight,
    };
  });
  check(
    'safe area → the margin-note composer clears the landscape notch and home bar',
    marginNote.left >= 44 && marginNote.bottom <= marginNote.vh - 21 && marginNote.right <= marginNote.vw,
    JSON.stringify(marginNote),
  );
  await page.keyboard.press('Escape');
  await idle();

  await setSafeArea({ top: 0, left: 44, right: 44, bottom: 21 });
  await page.setViewport({ width: 480, height: 320, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto(`${url}#pins=5109,4714,murple,24,Nice+crimp`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  await page.evaluate(() => document.getElementById('savedBtn').click());
  await page.waitForSelector('#collections[open]');
  await idle();
  const safeSheet = await page.evaluate(() => {
    const r = document.querySelector('#collections .sheet').getBoundingClientRect();
    return {
      left: Math.round(r.left),
      right: Math.round(r.right),
      width: Math.round(r.width),
      vw: window.innerWidth,
    };
  });
  check(
    'safe area → the Share & save sheet stays inside both notches',
    safeSheet.left >= 16 + 44 - 1 &&
      safeSheet.right <= safeSheet.vw - 16 - 44 + 1 &&
      safeSheet.width <= 480 - 32 - 2 * 44 + 1,
    JSON.stringify(safeSheet),
  );
  await page.evaluate(() => document.getElementById('collections').close());
  await idle();

  await resetBoard();
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('#dropBtn');
  await page.evaluate(() => document.getElementById('dropBtn').click());
  await idle();
  await tapPlan();
  const safeBottomSheet = await page.evaluate(() => {
    const sheet = document.querySelector('#composer .sheet');
    const r = sheet.getBoundingClientRect();
    const style = getComputedStyle(sheet);
    return {
      left: Math.round(r.left),
      right: Math.round(r.right),
      width: Math.round(r.width),
      vw: window.innerWidth,
      padL: Math.round(parseFloat(style.paddingLeft)),
      padR: Math.round(parseFloat(style.paddingRight)),
      padB: Math.round(parseFloat(style.paddingBottom)),
    };
  });
  check(
    'safe area → the composer bottom sheet pads clear of both notches and the home bar',
    Math.abs(safeBottomSheet.width - safeBottomSheet.vw) <= 1 &&
      safeBottomSheet.left <= 1 &&
      safeBottomSheet.padL >= 18 + 44 &&
      safeBottomSheet.padR >= 18 + 44 &&
      safeBottomSheet.padB >= 16 + 21,
    JSON.stringify(safeBottomSheet),
  );
  await page.keyboard.press('Escape');
  await idle();
  await setSafeArea({ top: 0, left: 0, right: 0, bottom: 0 });
  await cdp.detach();

  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await resetBoard();
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('#dropBtn');
  await idle();
  const boardTitleHit = await page.evaluate(() => {
    const rect = document.getElementById('boardName').getBoundingClientRect();
    const drop = document.getElementById('dropBtn');
    const dropRect = drop.getBoundingClientRect();
    const dropHit = getComputedStyle(drop, '::before');
    return {
      noteShown: !document.getElementById('boardNote').hidden,
      w: Math.round(rect.width),
      h: Math.round(rect.height),
      dropW: Math.round(dropRect.width),
      dropH: Math.round(parseFloat(dropHit.height) || 0),
    };
  });
  check(
    'mobile → the collection title and Drop a pin have thumb-sized tap targets',
    boardTitleHit.noteShown &&
      boardTitleHit.w >= 44 &&
      boardTitleHit.h >= 44 &&
      boardTitleHit.dropW >= 44 &&
      boardTitleHit.dropH >= 44,
    JSON.stringify(boardTitleHit),
  );

  /* 12 - Add and Next Pin keep a circuit run moving and the board still. */
  await resetBoard();
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('#dropBtn');
  /* Let the resize debounce from the earlier viewport test settle first. */
  await new Promise((resolve) => setTimeout(resolve, 160));
  await idle();
  await page.evaluate(() => document.getElementById('dropBtn').click());
  await idle();
  const runStart = await page.evaluate(() => ({
    cancel: document.getElementById('pickCancel').textContent,
  }));
  check('add run → the first picking bar says Cancel', runStart.cancel === 'Cancel', runStart.cancel);
  await tapPlan();
  const runComposer = await page.evaluate(() => ({
    save: document.getElementById('savePin').textContent,
    next: document.getElementById('nextPinBtn').textContent,
    nextHidden: document.getElementById('nextPinBtn').hidden,
    colour: document.querySelector('.colour.is-selected')?.dataset.colour,
    number: document.getElementById('number').value,
  }));
  check(
    'add run → the composer offers Add and Next Pin',
    runComposer.save === 'Add' &&
      runComposer.next === 'Next Pin' &&
      !runComposer.nextHidden &&
      runComposer.colour === '' &&
      runComposer.number === '',
    JSON.stringify(runComposer),
  );
  await page.click('#colourChip');
  await page.click('[data-colour="green"]');
  const runDefault = await page.evaluate(() => ({
    colour: document.querySelector('.colour.is-selected')?.dataset.colour,
    number: document.getElementById('number').value,
    detected: document.getElementById('numberChip').classList.contains('is-detected'),
  }));
  check(
    'add run → a fresh circuit defaults to 1 without claiming the note supplied it',
    runDefault.colour === 'green' && runDefault.number === '1' && !runDefault.detected,
    JSON.stringify(runDefault),
  );
  const beforeFirstSave = await page.evaluate(() => document.getElementById('stage').style.transform);
  await page.click('#nextPinBtn');
  await idle();
  const afterNext = await page.evaluate(() => ({
    composer: document.getElementById('composer').open,
    pickbar: !document.getElementById('pickbar').hidden,
    cancel: document.getElementById('pickCancel').textContent,
    pins: document.querySelectorAll('.pin').length,
    selected: document.querySelectorAll('.pin.is-selected').length,
    cardHidden: document.getElementById('card').hidden,
    label: document.querySelector('.pin:last-child')?.getAttribute('aria-label') || '',
    transform: document.getElementById('stage').style.transform,
    toast: document.getElementById('toastText').textContent,
  }));
  check(
    'Next Pin saves, returns to picking with Done, and keeps the board still',
    !afterNext.composer &&
      afterNext.pickbar &&
      afterNext.cancel === 'Done' &&
      afterNext.pins === 1 &&
      afterNext.selected === 0 &&
      afterNext.cardHidden &&
      /^Green 1 pin at /.test(afterNext.label) &&
      afterNext.transform === beforeFirstSave &&
      /pinned/i.test(afterNext.toast),
    JSON.stringify({ ...afterNext, beforeFirstSave }),
  );
  await tapPlan();
  const secondDraft = await page.evaluate(() => ({
    colour: document.querySelector('.colour.is-selected')?.dataset.colour,
    number: document.getElementById('number').value,
  }));
  check(
    'the next spot reopens on Green 2',
    secondDraft.colour === 'green' && secondDraft.number === '2',
    JSON.stringify(secondDraft),
  );
  const beforeSecondSave = await page.evaluate(() => document.getElementById('stage').style.transform);
  await page.click('#nextPinBtn');
  await idle();
  const afterSecond = await page.evaluate(() => ({
    pickbar: !document.getElementById('pickbar').hidden,
    cancel: document.getElementById('pickCancel').textContent,
    pins: document.querySelectorAll('.pin').length,
    transform: document.getElementById('stage').style.transform,
  }));
  check(
    'a second Next Pin keeps the loop and the map still',
    afterSecond.pickbar &&
      afterSecond.cancel === 'Done' &&
      afterSecond.pins === 2 &&
      afterSecond.transform === beforeSecondSave,
    JSON.stringify({ ...afterSecond, beforeSecondSave }),
  );
  await page.click('#pickCancel');
  await idle();
  const afterDone = await page.evaluate(() => ({
    pickbarHidden: document.getElementById('pickbar').hidden,
    selected: document.querySelectorAll('.pin.is-selected').length,
    cardHidden: document.getElementById('card').hidden,
    transform: document.getElementById('stage').style.transform,
    labels: [...document.querySelectorAll('.pin')].map((pin) => pin.getAttribute('aria-label') || ''),
    cancel: document.getElementById('pickCancel').textContent,
  }));
  check(
    'Done ends the run without moving the board or opening a card',
    afterDone.pickbarHidden &&
      afterDone.selected === 0 &&
      afterDone.cardHidden &&
      afterDone.transform === afterSecond.transform &&
      afterDone.labels.every((label, index) => label.startsWith(`Green ${index + 1} pin at `)) &&
      afterDone.cancel === 'Cancel',
    JSON.stringify(afterDone),
  );
  await page.click('#addBtn');
  await idle();
  await tapPlan();
  const thirdDraft = await page.evaluate(() => ({
    colour: document.querySelector('.colour.is-selected')?.dataset.colour,
    number: document.getElementById('number').value,
  }));
  check(
    'Add pin picks the circuit sequence up at Green 3',
    thirdDraft.colour === 'green' && thirdDraft.number === '3',
    JSON.stringify(thirdDraft),
  );
  const beforeAdd = await page.evaluate(() => document.getElementById('stage').style.transform);
  await page.click('#savePin');
  await idle();
  const afterAdd = await page.evaluate(() => ({
    composer: document.getElementById('composer').open,
    pickbarHidden: document.getElementById('pickbar').hidden,
    selected: document.querySelectorAll('.pin.is-selected').length,
    cardHidden: document.getElementById('card').hidden,
    pins: document.querySelectorAll('.pin').length,
    transform: document.getElementById('stage').style.transform,
    label: document.querySelector('.pin[aria-label^="Green 3"]')?.getAttribute('aria-label') || '',
  }));
  check(
    'Add saves and finishes with the board still',
    !afterAdd.composer &&
      afterAdd.pickbarHidden &&
      afterAdd.selected === 0 &&
      afterAdd.cardHidden &&
      afterAdd.pins === 3 &&
      afterAdd.transform === beforeAdd &&
      /^Green 3 pin at /.test(afterAdd.label),
    JSON.stringify({ ...afterAdd, beforeAdd }),
  );

  /* 13 - clusters are a 44px pill and tapping one on a phone zooms to split it. */
  await resetBoard();
  await page.goto('about:blank');
  await page.goto(`${url}#pins=5000,4714,green,1;5600,4714,green,2`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  const blank = await page.evaluate(() => {
    const viewport = document.getElementById('viewport').getBoundingClientRect();
    const stage = document.getElementById('stage').getBoundingClientRect();
    const left = Math.max(viewport.left, stage.left);
    const top = Math.max(viewport.top, stage.top);
    return { x: left + 28, y: top + 28 };
  });
  await page.touchscreen.tap(blank.x, blank.y);
  await page.waitForSelector('.cluster', { timeout: 3000 });
  await idle();
  const mobileCluster = await page.evaluate(() => {
    const cluster = document.querySelector('.cluster');
    const rect = cluster.getBoundingClientRect();
    return {
      count: document.querySelectorAll('.cluster').length,
      label: cluster.getAttribute('aria-label'),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      hidden: document.querySelectorAll('.pin[hidden]').length,
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
  });
  check(
    'mobile → a cluster pill is a 44px tap target with both pins hidden',
    mobileCluster.count === 1 &&
      mobileCluster.height === 44 &&
      mobileCluster.width >= 44 &&
      mobileCluster.hidden === 2 &&
      mobileCluster.label.startsWith('2 pins here: Green 1, 2.'),
    JSON.stringify(mobileCluster),
  );
  await page.touchscreen.tap(mobileCluster.x, mobileCluster.y);
  await idle();
  const mobileSplit = await page.evaluate(() => ({
    clusters: document.querySelectorAll('.cluster').length,
    hidden: document.querySelectorAll('.pin[hidden]').length,
    visible: document.querySelectorAll('.pin:not([hidden])').length,
  }));
  check(
    'mobile → tapping a cluster zooms until both pins are visible',
    mobileSplit.clusters === 0 && mobileSplit.hidden === 0 && mobileSplit.visible === 2,
    JSON.stringify(mobileSplit),
  );
}
