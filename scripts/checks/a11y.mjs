/**
 * Accessibility and focus checks: accessible names, tab order, focus return,
 * live announcements, touch target sizes and reduced-motion handling.
 *
 * Each suite sets up its own page through h.begin, so it can run alone or in
 * any order.
 */
export async function run(h) {
  const { page, url, resetBoard, begin, idle, check } = h;

  const nameAudit = () =>
    page.evaluate(() => {
      const visible = (el) => {
        if (!(el instanceof HTMLElement)) return false;
        if (el.hidden) return false;
        const s = getComputedStyle(el);
        if (s.visibility === 'hidden' || s.display === 'none') return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      };
      const nameOf = (el) => {
        const labelledBy = el.getAttribute('aria-labelledby');
        if (labelledBy) {
          const text = labelledBy
            .split(/\s+/)
            .map((id) => document.getElementById(id)?.textContent || '')
            .join(' ')
            .trim();
          if (text) return text;
        }
        const aria = (el.getAttribute('aria-label') || '').trim();
        if (aria) return aria;
        if (el.id) {
          const label = [...document.querySelectorAll('label')].find((item) => item.htmlFor === el.id);
          if (label?.textContent.trim()) return label.textContent.trim();
        }
        const wrapped = el.closest('label');
        if (wrapped?.textContent.trim()) return wrapped.textContent.trim();
        if (el instanceof HTMLInputElement && ['button', 'submit', 'reset'].includes(el.type)) return el.value.trim();
        if (el instanceof HTMLImageElement) return el.alt.trim();
        const text = (el.textContent || '').trim();
        if (text) return text;
        return (el.getAttribute('title') || '').trim();
      };
      const selector =
        'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="radio"], [role="checkbox"], [role="tab"], [tabindex]';
      const missing = [];
      let count = 0;
      for (const el of document.querySelectorAll(selector)) {
        if (!visible(el)) continue;
        count += 1;
        if (!nameOf(el)) {
          const cls = typeof el.className === 'string' ? el.className : '';
          missing.push(
            `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${cls ? `.${cls.trim().split(/\s+/).join('.')}` : ''}`,
          );
        }
      }
      const positiveTabindex = [...document.querySelectorAll('[tabindex]')]
        .filter((el) => Number(el.getAttribute('tabindex')) > 0)
        .map((el) => el.id || el.tagName.toLowerCase());
      return { count, missing, positiveTabindex };
    });

  const missingNames = [];
  const positiveTabs = [];
  const collect = async (label) => {
    const result = await nameAudit();
    for (const item of result.missing) missingNames.push(`${label}: ${item}`);
    for (const item of result.positiveTabindex) positiveTabs.push(`${label}: ${item}`);
  };

  await begin({ snap: false });
  await page.goto(url, { waitUntil: 'load' });
  await idle();
  await collect('empty board');

  await resetBoard();
  await page.goto(`${url}#u=3xx,3my,o,One&g=2e4,4s8,7,Two`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  await collect('board and pin card');
  await page.click('#cardMenuBtn');
  await idle();
  await collect('pin card menu');
  await page.keyboard.press('Escape');
  await idle();
  await page.click('#problemsBtn');
  await idle();
  await collect('problems list');

  await resetBoard();
  await page.goto(url, { waitUntil: 'load' });
  await page.click('#dropBtn');
  await idle();
  await page.mouse.click(620, 430);
  await page.waitForSelector('#composer[open]');
  await idle();
  await collect('composer');
  await page.click('#colourChip');
  await idle();
  await collect('colour palette');
  await page.click('#colourChip');
  await idle();
  await page.keyboard.press('Escape');
  await idle();

  await page.goto(`${url}#u=3xx,3my,o,One&g=2e4,4s8,7,Two`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  await page.click('#savedBtn');
  await page.waitForSelector('#collections[open]');
  await idle();
  await collect('collections sheet');
  await page.click('#aboutBtn');
  await idle();
  await collect('about card');
  await page.click('#aboutBackBtn');
  await idle();
  await page.click('#newCollectionBtn');
  await idle();
  await collect('new collection form');
  await page.keyboard.press('Escape');
  await idle();
  await page.click('.collec.is-current .collec__inline .collec__share');
  await page.waitForSelector('#shareCard[open]');
  await idle();
  await collect('share card');
  await page.click('#shareCard [data-share-close]');
  await idle();
  await page.keyboard.press('Escape');
  await idle();

  check('every visible control has an accessible name', missingNames.length === 0, missingNames.join(' | '));
  check('no control uses a positive tabindex', positiveTabs.length === 0, positiveTabs.join(' | '));

  /* Focus returns to openers, including a row that was re-rendered meanwhile. */
  await page.goto(`${url}#u=3xx,3my,o,One&g=2e4,4s8,7,Two`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  await page.focus('#savedBtn');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#collections[open]');
  await idle();
  const inSheet = await page.evaluate(() => document.getElementById('collections').contains(document.activeElement));
  await page.keyboard.press('Escape');
  await idle();
  const backToSaved = await page.evaluate(() => document.activeElement?.id === 'savedBtn');
  check(
    'collections dialog focuses inside and returns focus to Saved on close',
    inSheet && backToSaved,
    JSON.stringify({ inSheet, backToSaved }),
  );

  await page.click('#savedBtn');
  await page.waitForSelector('#collections[open]');
  await idle();
  await page.evaluate(() => {
    window.__a11yOldShare = document.querySelector('.collec.is-current .collec__inline .collec__share');
  });
  await page.click('.collec.is-current .collec__inline .collec__share');
  await page.waitForSelector('#shareCard[open]');
  await idle();
  await page.evaluate(() => {
    window.dispatchEvent(new StorageEvent('storage', { key: 'pinboard.collections.v1' }));
  });
  await idle();
  const rowRerendered = await page.evaluate(() => !window.__a11yOldShare.isConnected);
  await page.click('#shareCard [data-share-close]');
  await idle();
  const shareFocus = await page.evaluate(() => ({
    cls: document.activeElement?.className || '',
    insideCurrentRow: Boolean(document.activeElement?.closest('.collec.is-current')),
  }));
  check(
    'closing the share card returns focus to its row after the row re-rendered',
    rowRerendered && String(shareFocus.cls).includes('collec__share') && shareFocus.insideCurrentRow,
    JSON.stringify({ rowRerendered, shareFocus }),
  );
  await page.keyboard.press('Escape');
  await idle();

  await resetBoard();
  await page.goto(url, { waitUntil: 'load' });
  await idle();
  await page.focus('#dropBtn');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#pickbar:not([hidden])');
  await idle();
  const pickingPrompt = await page.evaluate(() =>
    document.getElementById('liveStatus').textContent.replace(/\u200b/g, ''),
  );
  await page.keyboard.press('Escape');
  await idle();
  const focusAfterPickCancel = await page.evaluate(() => document.activeElement?.id === 'dropBtn');
  check(
    'picking announces its prompt and Escape returns focus to the opener',
    pickingPrompt === 'Tap the plan to place a pin' && focusAfterPickCancel,
    JSON.stringify({ pickingPrompt, focusAfterPickCancel }),
  );

  await page.focus('#dropBtn');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#pickbar:not([hidden])');
  await page.mouse.click(620, 430);
  await page.waitForSelector('#composer[open]');
  await idle();
  await page.keyboard.press('Escape');
  await idle();
  const composerVisibleFocus = await page.evaluate(() => {
    const active = document.activeElement;
    if (!active || active === document.body) return '';
    return active.id || active.className || active.tagName;
  });
  check(
    'closing the composer leaves focus on a visible control',
    Boolean(composerVisibleFocus) && composerVisibleFocus !== 'BODY',
    composerVisibleFocus,
  );

  await page.goto(`${url}#u=3xx,3my,o,One`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  await page.focus('#cardMenuBtn');
  await page.keyboard.press('Enter');
  await page.click('#editBtn');
  await page.waitForSelector('#composer[open]');
  await idle();
  await page.keyboard.press('Escape');
  await idle();
  const editComposerFocus = await page.evaluate(() => document.activeElement?.id || '');
  check(
    'closing an edit composer re-focuses the pin card menu control',
    editComposerFocus === 'cardMenuBtn',
    editComposerFocus,
  );

  /* Modal dialogs trap Tab and keyboard focus rings are visible. */
  await page.click('#cardMenuBtn');
  await idle();
  await page.keyboard.press('Escape');
  await idle();
  await page.click('#savedBtn');
  await page.waitForSelector('#collections[open]');
  await idle();
  let trapped = true;
  let visibleRing = true;
  for (let i = 0; i < 14; i += 1) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const active = document.activeElement;
      const style = active instanceof Element ? getComputedStyle(active) : null;
      return {
        inside: Boolean(active && document.getElementById('collections').contains(active)),
        outline: style ? style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 1 : false,
        el: active ? `${active.tagName}.${active.className}` : '',
      };
    });
    if (!info.inside) trapped = false;
    if (!info.outline) visibleRing = false;
  }
  check('Tab stays inside the modal collections dialog', trapped);
  check('keyboard focus rings are visible on every dialog control', visibleRing);
  await page.keyboard.press('Escape');
  await idle();

  /* Announcements use an always-present polite status region. */
  const liveRegion = await page.evaluate(() => {
    const el = document.getElementById('liveStatus');
    const style = el ? getComputedStyle(el) : null;
    return {
      exists: Boolean(el),
      role: el?.getAttribute('role') || '',
      live: el?.getAttribute('aria-live') || '',
      atomic: el?.getAttribute('aria-atomic') || '',
      visuallyHidden: Boolean(style && style.position === 'absolute' && parseFloat(style.width) <= 1.5),
    };
  });
  check(
    'a polite live status region is always available to assistive tech',
    liveRegion.exists &&
      liveRegion.role === 'status' &&
      liveRegion.live === 'polite' &&
      liveRegion.atomic === 'true' &&
      liveRegion.visuallyHidden,
    JSON.stringify(liveRegion),
  );
  await page.goto(`${url}#u=3xx,3my,o,One&g=2e4,4s8,7,Two`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  await page.click('#tidyBtn');
  await idle();
  const toastAnnouncement = await page.evaluate(() =>
    document.getElementById('liveStatus').textContent.replace(/\u200b/g, ''),
  );
  check('toasts are announced through the live region', /Markers tidied/.test(toastAnnouncement), toastAnnouncement);

  /* Colour palette behaves like a radio group with arrow keys. */
  await resetBoard();
  await page.goto(url, { waitUntil: 'load' });
  await page.click('#dropBtn');
  await idle();
  await page.mouse.click(620, 430);
  await page.waitForSelector('#composer[open]');
  await idle();
  await page.click('#colourChip');
  await idle();
  await page.focus('.colour.is-selected');
  const paletteFocus = await page.evaluate(() => ({
    isColour: Boolean(document.activeElement?.classList.contains('colour')),
    colour: document.activeElement?.dataset.colour || '',
  }));
  await page.keyboard.press('ArrowRight');
  await idle();
  const paletteNext = await page.evaluate(() => ({
    colour: document.querySelector('.colour.is-selected')?.dataset.colour || '',
    focused: document.activeElement?.dataset.colour || '',
    open: !document.getElementById('colourPicker').hidden,
  }));
  check(
    'the colour palette is a radio group with roving arrow-key focus',
    paletteFocus.isColour &&
      paletteNext.colour === 'blue' &&
      paletteNext.focused === paletteNext.colour &&
      paletteNext.open,
    JSON.stringify({ paletteFocus, paletteNext }),
  );
  await page.keyboard.press('Escape');
  await idle();
  await page.keyboard.press('Escape');
  await idle();

  /* Reduced motion: camera and interface animations do not travel. */
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.goto(`${url}#u=3xx,3my,o,One&g=2e4,4s8,7,Two`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  await page.click('#nextPin');
  await idle();
  await page.click('#tidyBtn');
  await idle();
  const reduced = await page.evaluate(() => {
    const names = document.querySelector('.card__names');
    const toast = document.getElementById('toast');
    const stage = document.getElementById('stage');
    return {
      matches: matchMedia('(prefers-reduced-motion: reduce)').matches,
      namesDuration: names ? getComputedStyle(names).animationDuration : '',
      toastDuration: toast ? getComputedStyle(toast).animationDuration : '',
      animating: stage.classList.contains('is-animating'),
    };
  });
  const durationMs = (value) => {
    if (value.endsWith('ms')) return parseFloat(value);
    if (value.endsWith('s')) return parseFloat(value) * 1000;
    return Number.parseFloat(value) || 0;
  };
  check(
    'reduced motion removes camera travel and shortens interface animations',
    reduced.matches &&
      !reduced.animating &&
      durationMs(reduced.namesDuration) <= 0.01 &&
      durationMs(reduced.toastDuration) <= 0.01,
    JSON.stringify(reduced),
  );

  /* Phone touch targets: measure the visible control or its coarse-pointer hit area. */
  await begin({ width: 390, height: 844, isMobile: true, hasTouch: true, snap: false });
  await page.goto(`${url}#u=3xx,3my,o,One&g=2e4,4s8,7,Two`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  const smallTargets = (rootSelector) =>
    page.evaluate((rootSelector) => {
      const root = document.querySelector(rootSelector) || document.body;
      const visible = (el) => {
        if (!(el instanceof HTMLElement) || el.hidden) return false;
        const s = getComputedStyle(el);
        if (s.display === 'none' || s.visibility === 'hidden') return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      };
      /** @param {HTMLElement} el @returns {{ w: number, h: number } | null} */
      const pseudoSize = (el) => {
        const s = getComputedStyle(el, '::before');
        if (!s || s.content === 'none' || s.display === 'none') return null;
        const w = parseFloat(s.width);
        const h = parseFloat(s.height);
        if (!Number.isFinite(w) || !Number.isFinite(h)) return null;
        return { w, h };
      };
      const out = [];
      for (const el of root.querySelectorAll(
        'button, input:not([type="hidden"]), select, textarea, [role="button"], [role="checkbox"], [role="radio"]',
      )) {
        if (!visible(el)) continue;
        if (el.id === 'viewport' || el.closest('.visually-hidden')) continue;
        const target = el instanceof HTMLInputElement && el.closest('label') ? el.closest('label') : el;
        if (!(target instanceof HTMLElement)) continue;
        const rect = target.getBoundingClientRect();
        const pseudo = pseudoSize(target) || pseudoSize(el);
        const width = Math.max(rect.width, pseudo?.w || 0);
        const height = Math.max(rect.height, pseudo?.h || 0);
        if (width < 43.5 || height < 43.5) {
          const cls = typeof el.className === 'string' ? el.className : '';
          out.push(`${el.id || cls || el.tagName} ${Math.round(width)}x${Math.round(height)}`);
        }
      }
      return out.slice(0, 24);
    }, rootSelector);

  const boardTargets = await smallTargets('body');
  check('phone board controls have 44px touch targets', boardTargets.length === 0, JSON.stringify(boardTargets));

  await page.click('#problemsBtn');
  await idle();
  const listTargets = await smallTargets('#card');
  check('phone problems-list controls have 44px touch targets', listTargets.length === 0, JSON.stringify(listTargets));

  await page.click('#savedBtn');
  await page.waitForSelector('#collections[open]');
  await idle();
  const sheetTargets = await smallTargets('#collections');
  check(
    'phone collections sheet controls have 44px touch targets',
    sheetTargets.length === 0,
    JSON.stringify(sheetTargets),
  );
  await page.click('#aboutBtn');
  await idle();
  const aboutTargets = await smallTargets('#collections');
  check('phone about card controls have 44px touch targets', aboutTargets.length === 0, JSON.stringify(aboutTargets));
  await page.click('#aboutBackBtn');
  await idle();
  await page.click('#newCollectionBtn');
  await idle();
  const formTargets = await smallTargets('#collections');
  check(
    'phone new-collection form controls have 44px touch targets',
    formTargets.length === 0,
    JSON.stringify(formTargets),
  );
  await page.keyboard.press('Escape');
  await idle();
  await h.rowAction(page, '.collec.is-current', 'collec__share');
  await page.waitForSelector('#shareCard[open]');
  await idle();
  const shareTargets = await smallTargets('#shareCard');
  check('phone share card controls have 44px touch targets', shareTargets.length === 0, JSON.stringify(shareTargets));
  await page.click('#shareCard [data-share-close]');
  await idle();
  await page.keyboard.press('Escape');
  await idle();

  await resetBoard();
  await page.goto(url, { waitUntil: 'load' });
  await page.click('#dropBtn');
  await idle();
  await page.mouse.click(200, 400);
  await page.waitForSelector('#composer[open]');
  await idle();
  const composerTargets = await smallTargets('#composer');
  check(
    'phone composer controls have 44px touch targets',
    composerTargets.length === 0,
    JSON.stringify(composerTargets),
  );
}
