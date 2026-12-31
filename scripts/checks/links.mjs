/**
 * Sections 1-2d: shared links, zoom and the tool rail, pin sizes, and the card menu.
 *
 * Each suite sets up its own page through h.begin, so it can run alone or in
 * any order.
 */
export async function run(h) {
  const { page, url, resetBoard, begin, idle, check } = h;

  await begin({ snap: false });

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
  check(
    'link → document title leads with the collection and the selected pin',
    view.docTitle === 'Shared collection · Nice crimp by the arêtes — Works Pins',
    view.docTitle,
  );
  check('link → one pin marker', view.pinCount === 1, String(view.pinCount));
  check('link → pin draws a bubble and stem', view.bubble && view.stem);
  check('pin numbers cannot be selected', view.pinSelect === 'none', view.pinSelect);
  check('link → number on the pin', view.pinNumber === '24', view.pinNumber);
  check('link → opens zoomed on the spot', /scale\(1\.45\)/.test(view.zoom), view.zoom);
  check('heading font is Excalifont', view.font.includes('Excalifont'), view.font);

  const panelLook = await page.evaluate(() => {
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
    'card, collection note and picking bar share one panel style',
    panelLook.card === panelLook.note && panelLook.note === panelLook.pickbar,
    JSON.stringify(panelLook),
  );
  const flatSheet = await page.evaluate(() => {
    const area = getComputedStyle(document.querySelector('.map-area'));
    const card = getComputedStyle(document.getElementById('card'));
    const stage = getComputedStyle(document.getElementById('stage'));
    return {
      bodyBg: getComputedStyle(document.body).backgroundColor,
      areaBg: area.backgroundColor,
      areaImage: area.backgroundImage,
      cardShadow: card.boxShadow,
      stageShadow: stage.boxShadow,
    };
  });
  check(
    'the sheet is plain white with no dot grid and flat card and map shadows',
    flatSheet.bodyBg === 'rgb(255, 255, 255)' &&
      flatSheet.areaBg === 'rgb(255, 255, 255)' &&
      flatSheet.areaImage === 'none' &&
      flatSheet.cardShadow === 'none' &&
      flatSheet.stageShadow === 'none',
    JSON.stringify(flatSheet),
  );

  await page.click('#zoomFit');
  await idle();
  const fittedDesktop = await page.evaluate(() => {
    const zoom = getComputedStyle(document.querySelector('.zoom'));
    return {
      transform: document.getElementById('stage').style.transform,
      opacity: zoom.opacity,
      pointer: zoom.pointerEvents,
    };
  });
  check('fit button shows the whole plan', /scale\(1\)/.test(fittedDesktop.transform), fittedDesktop.transform);
  check(
    'zoom controls hide while the plan is at fit',
    fittedDesktop.opacity === '0' && fittedDesktop.pointer === 'none',
    JSON.stringify(fittedDesktop),
  );

  /* At fit the key path still zooms, which brings the controls back. */
  await page.focus('#viewport');
  await page.keyboard.press('+');
  await idle();
  const peeked = await page.evaluate(() => {
    const zoom = getComputedStyle(document.querySelector('.zoom'));
    return {
      transform: document.getElementById('stage').style.transform,
      opacity: zoom.opacity,
      pointer: zoom.pointerEvents,
    };
  });
  check(
    'zoom keys work while the controls are hidden',
    /scale\(1\.4\)/.test(peeked.transform) && peeked.opacity === '1' && peeked.pointer === 'auto',
    JSON.stringify(peeked),
  );

  await page.click('#zoomIn');
  await idle();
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
  check(
    'the zoom column opens below the rail without covering it',
    zoomedRail.gap >= 4 && zoomedRail.gap <= 8,
    JSON.stringify(zoomedRail),
  );
  await page.click('#zoomFit');
  await idle();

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
  check(
    'Places and Tidy are direct tool buttons, not a menu',
    railTools.labelsInRail &&
      railTools.tidyInRail &&
      railTools.tidyHidden &&
      railTools.planGone &&
      railTools.label === 'Hide Places' &&
      railTools.tidyLabel === 'Tidy',
    JSON.stringify(railTools),
  );
  await page.click('#labelsBtn');
  await idle();
  const labelsAfter = await page.evaluate(() => ({
    opacity: getComputedStyle(document.querySelector('.plan text')).opacity,
    pressed: document.getElementById('labelsBtn').getAttribute('aria-pressed'),
    label: document.getElementById('labelsText').textContent,
    aria: document.getElementById('labelsBtn').getAttribute('aria-label'),
  }));
  check(
    'labels toggle hides the hand labels',
    labelsBefore === '1' && labelsAfter.opacity === '0',
    `${labelsBefore} → ${labelsAfter.opacity}`,
  );
  check('labels toggle updates aria-pressed', labelsAfter.pressed === 'false', labelsAfter.pressed);
  check(
    'labels button offers to show them again',
    labelsAfter.label === 'Show Places' && labelsAfter.aria === 'Show Places',
    JSON.stringify(labelsAfter),
  );
  await page.click('#labelsBtn');
  await idle();
  const labelsBack = await page.evaluate(() => ({
    label: document.getElementById('labelsText').textContent,
    pressed: document.getElementById('labelsBtn').getAttribute('aria-pressed'),
  }));
  check(
    'labels button flips back to Hide Places',
    labelsBack.label === 'Hide Places' && labelsBack.pressed === 'true',
    JSON.stringify(labelsBack),
  );

  /* 2b — the one pin-size button cycles full → dots → tiny */
  const modeInfo = () =>
    page.evaluate(() => {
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
  check(
    'one pin-size button replaces the segmented control',
    pinMode.segments === 0 &&
      pinMode.mode === 'pin' &&
      pinMode.label === 'Full pins' &&
      pinMode.aria === 'Pin size: full pins, clustered',
    JSON.stringify(pinMode),
  );
  check(
    'pins default to the full marker',
    pinMode.stem === 'block' && pinMode.display === 'block',
    JSON.stringify(pinMode),
  );

  await page.click('#pinSizeBtn');
  await idle();
  const separateMode = await modeInfo();
  check(
    'the button cycles to separate full pins',
    separateMode.mode === 'separate' &&
      separateMode.label === 'Separate pins' &&
      separateMode.aria === 'Pin size: full pins, unclustered' &&
      !separateMode.dots &&
      !separateMode.tiny &&
      separateMode.stem === 'block' &&
      separateMode.display === 'block',
    JSON.stringify(separateMode),
  );

  await page.click('#pinSizeBtn');
  await idle();
  const dotMode = await modeInfo();
  check(
    'the button cycles to dots',
    dotMode.mode === 'dot' &&
      dotMode.label === 'Dots' &&
      dotMode.aria === 'Pin size: dots, clustered' &&
      dotMode.dots &&
      dotMode.stem === 'none' &&
      dotMode.display === 'block',
    JSON.stringify(dotMode),
  );

  await page.click('#pinSizeBtn');
  await idle();
  const tinyMode = await modeInfo();
  const tinyCard = await page.evaluate(() => !document.getElementById('card').hidden);
  check(
    'the button cycles on to tiny pins',
    tinyMode.mode === 'tiny' &&
      tinyMode.label === 'Tiny pins' &&
      tinyMode.aria === 'Pin size: tiny pins, unclustered' &&
      tinyMode.tiny &&
      tinyMode.display === 'block' &&
      tinyCard,
    JSON.stringify(tinyMode),
  );
  check(
    'tiny pins are small dots with the number in',
    tinyMode.stem === 'none' &&
      tinyMode.dot === 'none' &&
      tinyMode.hasNumber &&
      tinyMode.bubble !== null &&
      tinyMode.bubble < 24,
    JSON.stringify(tinyMode),
  );

  await page.click('#pinSizeBtn');
  await idle();
  const backToPins = await modeInfo();
  check(
    'the cycle wraps back to full pins',
    backToPins.mode === 'pin' && backToPins.stem === 'block',
    JSON.stringify(backToPins),
  );

  /* 2c — pin head size is fixed at the smallest */
  const head = await page.evaluate(() => ({
    control: Boolean(document.getElementById('headSizes')),
    buttons: document.querySelectorAll('[data-head]').length,
    scale: getComputedStyle(document.getElementById('markers')).getPropertyValue('--head-scale').trim(),
    width: document.querySelector('.pin__bubble').getBoundingClientRect().width,
  }));
  check('the S/M/L head size control is gone', !head.control && head.buttons === 0, JSON.stringify(head));
  check(
    'pin heads stay at the smallest size',
    head.scale === '0.8' && Math.abs(head.width - 46.4) < 1,
    JSON.stringify(head),
  );

  /* 2d - the card has only its header menu for Delete, Move and Edit */
  const cardExtras = await page.evaluate(() => ({
    copy: Boolean(document.getElementById('copyBtn')),
    locate: Boolean(document.getElementById('locateBtn')),
    share: Boolean(document.getElementById('shareBtn')),
    edit: Boolean(document.getElementById('editBtn')),
    move: Boolean(document.getElementById('moveBtn')),
    delete: Boolean(document.getElementById('deleteBtn')),
    menuBtn: Boolean(document.getElementById('cardMenuBtn')),
    menuHidden: document.getElementById('cardMenu').hidden,
    footer: Boolean(document.querySelector('.card__actions')),
  }));
  check(
    'the old copy, find and share buttons are gone from the card',
    !cardExtras.copy &&
      !cardExtras.locate &&
      !cardExtras.share &&
      cardExtras.edit &&
      cardExtras.move &&
      cardExtras.delete,
    JSON.stringify(cardExtras),
  );
  check(
    'Delete, Move and Edit live in one header menu, not a footer row',
    cardExtras.menuBtn && cardExtras.menuHidden && !cardExtras.footer,
    JSON.stringify(cardExtras),
  );
  await page.click('#cardMenuBtn');
  const cardMenuOpen = await page.evaluate(() => {
    const el = document.getElementById('cardMenu');
    const menu = el.getBoundingClientRect();
    return {
      hidden: el.hidden,
      expanded: document.getElementById('cardMenuBtn').getAttribute('aria-expanded'),
      actions: [...document.querySelectorAll('#cardMenu .card__menu-act')].map((b) => b.textContent.trim()),
      top: Math.round(menu.top),
      bottom: Math.round(menu.bottom),
      viewportH: window.innerHeight,
      caret: getComputedStyle(el, '::after').width,
      animation: getComputedStyle(el).animationName,
    };
  });
  check(
    'the header menu opens Delete, Move and Edit',
    !cardMenuOpen.hidden && cardMenuOpen.expanded === 'true' && cardMenuOpen.actions.join('|') === 'Delete|Move|Edit',
    JSON.stringify(cardMenuOpen),
  );
  check(
    'the header menu opens inside the page above its card',
    cardMenuOpen.top >= 0 && cardMenuOpen.bottom <= cardMenuOpen.viewportH,
    JSON.stringify(cardMenuOpen),
  );
  check(
    'the header menu is joined to its button and eases in',
    cardMenuOpen.caret === '8px' && cardMenuOpen.animation === 'card-menu-in',
    JSON.stringify(cardMenuOpen),
  );
  await page.keyboard.press('Escape');
  await idle();
  const cardMenuClosed = await page.evaluate(() => ({
    hidden: document.getElementById('cardMenu').hidden,
    expanded: document.getElementById('cardMenuBtn').getAttribute('aria-expanded'),
    focus: document.activeElement.id,
  }));
  check(
    'Escape closes the card menu and returns focus to its button',
    cardMenuClosed.hidden && cardMenuClosed.expanded === 'false' && cardMenuClosed.focus === 'cardMenuBtn',
    JSON.stringify(cardMenuClosed),
  );

  await resetBoard();
}
