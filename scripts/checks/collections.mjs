/**
 * Section 6c: saved collections — the sheet, saving, sharing, renaming,
 * duplicating and deleting.
 *
 * Each suite sets up its own page through h.begin, so it can run alone or in
 * any order.
 */
export async function run(h) {
  const { page, url, resetBoard, shot, cardAction, rowAction, begin, idle, check } = h;
  const board = ['5109,4714,murple,24,First', '3100,6200,green,7,Second', '7000,7000,wasp,,Third'].join(';');
  const sizesIn = (text) => ({
    png: Number(/PNG ~([\d.]+) KB/.exec(text)?.[1] || 0),
    svg: Number(/SVG ~([\d.]+) KB/.exec(text)?.[1] || 0),
  });
  const linkLengthIn = (text) => Number(/^Link length: (\d+) characters$/.exec(text)?.[1] || 0);

  await begin({ snap: false });

  /* 6c - collections: the board you are on is one of them */
  await resetBoard();
  await page.goto(`${url}#pins=${board}`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();

  const col_opened = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    return { store, hash: location.hash };
  });
  check(
    'opening a link starts a collection',
    Boolean(col_opened.store) &&
      col_opened.store.items.length === 1 &&
      col_opened.store.current === col_opened.store.items[0].id,
    JSON.stringify(col_opened.store?.items.map((entry) => entry.name)),
  );
  check(
    'the link collection is named for what it is',
    col_opened.store.items[0].name === 'Shared collection',
    col_opened.store.items[0].name,
  );

  /* A reload of the same link is the same collection, not a duplicate. */
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  const col_reloaded = await page.evaluate(
    () => JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null').items.length,
  );
  check('reloading the same link keeps one collection', col_reloaded === 1, String(col_reloaded));

  /* Moving is saving: there is no second step. */
  await cardAction(page, 'moveBtn');
  const col_editSpot = await page.evaluate(() => {
    /* Measured in the viewport, not the stage: a zoomed board's stage can stand
     taller than the window, putting a "30% of the stage" point under the
     picking bar. */
    const r = document.getElementById('viewport').getBoundingClientRect();
    return { x: Math.round(r.x + r.width * 0.55), y: Math.round(r.y + r.height * 0.5) };
  });
  await page.mouse.click(col_editSpot.x, col_editSpot.y);
  await idle();
  const col_autosaved = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    const current = store.items.find((entry) => entry.id === store.current);
    return {
      x: current.pins[0].x,
      pins: current.pins.length,
      composerOpen: document.getElementById('composer').open,
      pickbar: !document.getElementById('pickbar').hidden,
    };
  });
  check(
    'moving saves the collection without asking',
    col_autosaved.pins === 3 && col_autosaved.x !== 0.5109 && !col_autosaved.composerOpen && !col_autosaved.pickbar,
    JSON.stringify(col_autosaved),
  );

  /* The row should show when the collection was made, not when it was last
   saved, so push its save stamp a couple of days past its creation stamp. */
  await page.evaluate(() => {
    const key = 'pinboard.collections.v1';
    const store = JSON.parse(localStorage.getItem(key) || 'null');
    store.items[0].savedAt = store.items[0].createdAt + 2 * 86400000;
    localStorage.setItem(key, JSON.stringify(store));
  });
  await page.click('#savedBtn');
  await page.waitForSelector('#collections[open]');
  await idle();
  const col_sheet = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    const entry = store.items[0];
    return {
      rows: [...document.querySelectorAll('.collec')].map((el) => ({
        name: el.querySelector('.collec__name').textContent,
        meta: el.querySelector('.collec__meta').textContent,
        current: el.classList.contains('is-current'),
        badge: el.querySelector('.collec__badge')?.textContent || '',
      })),
      createdAt: entry.createdAt,
      createdLabel: new Date(entry.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
      savedLabel: new Date(entry.savedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
      saveForm: Boolean(document.getElementById('savedName')),
      startAgain: Boolean(document.getElementById('startAgainBtn') || document.getElementById('startAgainAsk')),
      heading: document.getElementById('collectionsTitle').textContent,
      lead: document.querySelector('#collections .collections__lead').textContent,
      savedAria: document.getElementById('savedBtn').getAttribute('aria-label'),
      savedTitle: document.getElementById('savedBtn').title,
      savedIcon: document.querySelector('#savedBtn svg').innerHTML,
      savedStatus: {
        shown: !document.getElementById('collectionsSaved').hidden,
        text: document.getElementById('collectionsSaved').textContent,
      },
    };
  });
  check(
    'the sheet lists collections and marks the current one',
    col_sheet.rows.length === 1 && col_sheet.rows[0].current && col_sheet.rows[0].badge === 'Current',
    JSON.stringify(col_sheet.rows),
  );
  check('a row says how much is in it', /^3 pins · /.test(col_sheet.rows[0].meta), col_sheet.rows[0].meta);
  check(
    'a row shows the collection’s creation date',
    col_sheet.createdAt > 0 &&
      col_sheet.rows[0].meta === `3 pins · ${col_sheet.createdLabel}` &&
      col_sheet.createdLabel !== col_sheet.savedLabel,
    JSON.stringify({ meta: col_sheet.rows[0].meta, created: col_sheet.createdLabel, saved: col_sheet.savedLabel }),
  );
  check('there is no separate save form to fill in', col_sheet.saveForm === false);
  check('there is no Start again control in the sheet', col_sheet.startAgain === false);
  check(
    'Saved carries a share mark and says it is for sharing or managing',
    /share or manage/i.test(col_sheet.savedAria) &&
      /share or manage/i.test(col_sheet.savedTitle) &&
      col_sheet.savedIcon.includes('M12 15V3'),
    JSON.stringify({ aria: col_sheet.savedAria, title: col_sheet.savedTitle }),
  );
  check(
    'the sheet is named Share & save and leads with both jobs',
    col_sheet.heading === 'Share & save' && /share/i.test(col_sheet.lead) && /collections/i.test(col_sheet.lead),
    JSON.stringify({ heading: col_sheet.heading, lead: col_sheet.lead }),
  );
  check(
    'Share & save shows when the current collection was saved',
    col_sheet.savedStatus.shown && col_sheet.savedStatus.text === 'Saved just now',
    JSON.stringify(col_sheet.savedStatus),
  );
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
  check(
    'a row with room shows Share, Rename and Delete directly on the line',
    col_inline.shown && col_inline.moreHidden && col_inline.actions.join('|') === 'Share|Rename|Delete',
    JSON.stringify(col_inline),
  );

  await page.evaluate(() => {
    window.__shared = null;
    Object.defineProperty(navigator, 'share', {
      value: async (data) => {
        window.__shared = data;
      },
      configurable: true,
    });
  });
  await rowAction(page, '.collec.is-current', 'collec__share');
  await page.waitForSelector('#shareCard[open]');
  await page.waitForFunction(
    () => {
      const image = document.getElementById('sharePreviewImg');
      return !document.getElementById('sharePreviewImage').hidden && image.complete && image.naturalWidth > 0;
    },
    { timeout: 4000 },
  );
  await idle();
  const readShareCard = () =>
    page.evaluate(() => {
      const dialog = document.getElementById('shareCard');
      const sheet = dialog.querySelector('.sheet');
      const rect = sheet.getBoundingClientRect();
      const image = document.getElementById('sharePreviewImg');
      const link = document.getElementById('shareLinkPreview');
      const active = document.activeElement;
      return {
        open: dialog.open,
        title: document.getElementById('shareCardTitle').textContent,
        tabs: [...dialog.querySelectorAll('[data-share-tab]')].map((button) => ({
          label: button.textContent.trim(),
          pressed: button.getAttribute('aria-pressed'),
        })),
        notes: [...dialog.querySelectorAll('[data-share-notes]')].map((button) => ({
          label: button.textContent.trim(),
          pressed: button.getAttribute('aria-pressed'),
        })),
        go: document.getElementById('shareGoBtn').textContent.trim(),
        copyShown: !document.getElementById('shareCopyBtn').hidden,
        hint: document.getElementById('shareCardHint').textContent,
        status: document.getElementById('shareCardStatus').textContent,
        circuitsShown: !document.getElementById('shareCircuits').hidden,
        circuitChips: [...document.querySelectorAll('#shareCircuitChips [data-share-circuit]')].map((button) => ({
          key: button.dataset.shareCircuit,
          label: button.textContent.trim(),
          pressed: button.getAttribute('aria-pressed'),
        })),
        includeAllHidden: document.getElementById('shareCircuitsAll').hidden,
        fileSize: document.getElementById('shareFileSize').textContent,
        imageShown: !document.getElementById('sharePreviewImage').hidden,
        linkShown: !link.hidden,
        imageAlt: image.alt,
        imageWidth: image.naturalWidth,
        imageSrc: image.getAttribute('src') || '',
        linkText: document.getElementById('shareLinkText').textContent,
        linkQr: Boolean(document.querySelector('#shareLinkQr svg')),
        linkQrLabel: document.querySelector('#shareLinkQr svg')?.getAttribute('aria-label') || '',
        collectionsOpen: document.getElementById('collections').open,
        oldImageRow: Boolean(document.querySelector('.collections__image')),
        focus: active ? active.getAttribute('data-share-tab') || active.id : '',
        width: Math.round(rect.width),
        inside: rect.left >= 0 && rect.right <= window.innerWidth && rect.top >= 0 && rect.bottom <= window.innerHeight,
      };
    });
  let shareCard = await readShareCard();
  let shareCardSizes = sizesIn(shareCard.fileSize);
  check(
    'Share opens a card with PNG, SVG and Link tabs and a with/without notes toggle',
    shareCard.open &&
      shareCard.title === 'Shared collection' &&
      shareCard.tabs.map((tab) => tab.label).join('|') === 'PNG|SVG|Link' &&
      shareCard.tabs.map((tab) => tab.pressed).join('|') === 'true|false|false' &&
      shareCard.notes.map((note) => note.label).join('|') === 'With notes|Without notes' &&
      shareCard.notes.map((note) => note.pressed).join('|') === 'true|false' &&
      shareCard.go === 'Share PNG' &&
      !shareCard.copyShown &&
      /Poster with the plan/.test(shareCard.hint) &&
      shareCard.imageShown &&
      !shareCard.linkShown &&
      shareCard.imageWidth === 1400 &&
      shareCard.imageSrc.startsWith('blob:') &&
      shareCard.imageAlt.includes('with notes') &&
      /^Approx file size: PNG ~\d+ KB · SVG ~\d+ KB$/.test(shareCard.fileSize) &&
      shareCardSizes.png > shareCardSizes.svg * 3 &&
      shareCard.collectionsOpen &&
      !shareCard.oldImageRow &&
      shareCard.circuitsShown &&
      shareCard.circuitChips.map((chip) => chip.label).join('|') === 'Murple 1|Green 1|Wasp 1' &&
      shareCard.circuitChips.every((chip) => chip.pressed === 'true') &&
      shareCard.includeAllHidden &&
      shareCard.focus === 'png' &&
      shareCard.width <= 400 &&
      shareCard.inside,
    JSON.stringify({ ...shareCard, sizes: shareCardSizes }),
  );
  await shot('share.png');

  /* Circuit toggles only appear with multiple circuits, filter previews and exports. */
  const initialFileSize = shareCard.fileSize;
  const readPreviewText = (terms) =>
    page.evaluate(async (list) => {
      const image = document.getElementById('sharePreviewImg');
      const text = await (await fetch(image.src)).text();
      return Object.fromEntries(list.map((term) => [term, text.includes(term)]));
    }, terms);
  const previewTerms = ['Murple 24', 'Green 7', 'Wasp', 'First', 'Second', 'Third'];
  const previewAll = await readPreviewText(previewTerms);
  await page.click('#shareCircuitChips [data-share-circuit="green"]');
  await page.waitForFunction(
    (oldSrc) => {
      const image = document.getElementById('sharePreviewImg');
      return image.complete && image.naturalWidth > 0 && image.src !== oldSrc;
    },
    { timeout: 4000 },
    shareCard.imageSrc,
  );
  await idle();
  const filteredCard = await readShareCard();
  const filteredSizes = sizesIn(filteredCard.fileSize);
  const previewFiltered = await readPreviewText(previewTerms);
  check(
    'excluding a circuit updates the image preview and its file size',
    Object.values(previewAll).every(Boolean) &&
      filteredCard.circuitChips.map((chip) => chip.pressed).join('|') === 'true|false|true' &&
      !filteredCard.includeAllHidden &&
      filteredCard.imageSrc !== shareCard.imageSrc &&
      previewFiltered['Murple 24'] &&
      previewFiltered.Wasp &&
      previewFiltered.First &&
      previewFiltered.Third &&
      !previewFiltered['Green 7'] &&
      !previewFiltered.Second &&
      filteredSizes.png < shareCardSizes.png &&
      filteredSizes.svg < shareCardSizes.svg,
    JSON.stringify({ previewAll, previewFiltered, filteredCard, filteredSizes }),
  );

  await page.click('#shareCircuitChips [data-share-circuit="wasp"]');
  await idle();
  await page.click('#shareCircuitChips [data-share-circuit="murple"]');
  await idle();
  const lastCircuitCard = await readShareCard();
  check(
    'the last included circuit cannot be switched off',
    lastCircuitCard.circuitChips.map((chip) => chip.pressed).join('|') === 'true|false|false' &&
      lastCircuitCard.status === 'Keep at least one circuit included.',
    JSON.stringify({ chips: lastCircuitCard.circuitChips, status: lastCircuitCard.status }),
  );

  await page.click('#shareCircuitsAll');
  await page.waitForFunction(
    (oldSrc) => {
      const image = document.getElementById('sharePreviewImg');
      return image.complete && image.naturalWidth > 0 && image.src !== oldSrc;
    },
    { timeout: 4000 },
    lastCircuitCard.imageSrc,
  );
  await idle();
  shareCard = await readShareCard();
  shareCardSizes = sizesIn(shareCard.fileSize);
  const previewRestored = await readPreviewText(previewTerms);
  check(
    'Include all restores every circuit and its preview',
    shareCard.circuitChips.every((chip) => chip.pressed === 'true') &&
      shareCard.includeAllHidden &&
      shareCard.fileSize === initialFileSize &&
      Object.values(previewRestored).every(Boolean) &&
      shareCard.status === '',
    JSON.stringify({ chips: shareCard.circuitChips, restored: previewRestored }),
  );

  await page.click('#shareCard [data-share-notes="false"]');
  await page.waitForFunction(
    () => {
      const image = document.getElementById('sharePreviewImg');
      return image.complete && image.naturalWidth > 0 && image.alt.includes('without notes');
    },
    { timeout: 4000 },
  );
  const shareCardNoNotes = await readShareCard();
  const noNotesSizes = sizesIn(shareCardNoNotes.fileSize);
  check(
    'choosing an image generates its notes and map-only previews',
    shareCardNoNotes.imageShown &&
      shareCardNoNotes.imageWidth > 900 &&
      shareCardNoNotes.imageWidth < 1000 &&
      shareCardNoNotes.imageSrc !== shareCard.imageSrc &&
      shareCardNoNotes.imageAlt.includes('without notes') &&
      /Just the map and pins/.test(shareCardNoNotes.hint) &&
      shareCardNoNotes.go === 'Share PNG' &&
      /^Approx file size: PNG ~\d+ KB · SVG ~\d+ KB$/.test(shareCardNoNotes.fileSize) &&
      noNotesSizes.png > noNotesSizes.svg * 3 &&
      noNotesSizes.svg !== shareCardSizes.svg,
    JSON.stringify({
      before: {
        src: shareCard.imageSrc,
        width: shareCard.imageWidth,
        size: shareCard.fileSize,
      },
      after: {
        src: shareCardNoNotes.imageSrc,
        width: shareCardNoNotes.imageWidth,
        hint: shareCardNoNotes.hint,
        size: shareCardNoNotes.fileSize,
      },
    }),
  );
  await page.click('#shareCard [data-share-notes="true"]');
  await idle();
  const shareCardBack = await readShareCard();
  check(
    'switching notes back reuses the generated preview',
    shareCardBack.imageSrc === shareCard.imageSrc &&
      shareCardBack.imageWidth === 1400 &&
      shareCardBack.imageAlt.includes('with notes'),
    JSON.stringify({ src: shareCardBack.imageSrc, width: shareCardBack.imageWidth }),
  );

  await page.click('#shareCard [data-share-tab="svg"]');
  await idle();
  const shareCardSvg = await readShareCard();
  const svgSizes = sizesIn(shareCardSvg.fileSize);
  check(
    'choosing SVG keeps the image preview, puts SVG size first and changes the action to Share SVG',
    shareCardSvg.tabs.map((tab) => tab.pressed).join('|') === 'false|true|false' &&
      shareCardSvg.go === 'Share SVG' &&
      shareCardSvg.imageShown &&
      !shareCardSvg.linkShown &&
      /^Approx file size: SVG ~\d+ KB · PNG ~\d+ KB$/.test(shareCardSvg.fileSize) &&
      svgSizes.png > svgSizes.svg * 3,
    JSON.stringify({ tabs: shareCardSvg.tabs, go: shareCardSvg.go, size: shareCardSvg.fileSize }),
  );

  await page.click('#shareCard [data-share-tab="link"]');
  await idle();
  const linkCard = await readShareCard();
  const withNotesLength = linkLengthIn(linkCard.fileSize);
  check(
    'choosing Link shows a preview of the link with notes',
    linkCard.tabs.map((tab) => tab.pressed).join('|') === 'false|false|true' &&
      linkCard.go === 'Share link' &&
      linkCard.copyShown &&
      !linkCard.imageShown &&
      linkCard.linkShown &&
      /Link to this collection, with its notes/.test(linkCard.hint) &&
      /^Link length: \d+ characters$/.test(linkCard.fileSize) &&
      withNotesLength > 0 &&
      /#[a-z]=/.test(linkCard.linkText) &&
      linkCard.linkText.includes('#u=') &&
      linkCard.linkText.includes('&g=') &&
      linkCard.linkText.includes('First') &&
      linkCard.linkText.includes('Second') &&
      linkCard.linkText.includes('Third') &&
      linkCard.linkQr &&
      linkCard.linkQrLabel.includes('with notes'),
    JSON.stringify({ go: linkCard.go, hint: linkCard.hint, size: linkCard.fileSize, link: linkCard.linkText }),
  );

  await page.click('#shareCircuitChips [data-share-circuit="green"]');
  await idle();
  const linkFilteredCard = await readShareCard();
  const linkFilteredLength = linkLengthIn(linkFilteredCard.fileSize);
  check(
    'excluding a circuit leaves it out of the link preview and QR link',
    linkFilteredCard.linkText.includes('#u=') &&
      linkFilteredCard.linkText.includes('&w=') &&
      !linkFilteredCard.linkText.includes('&g=') &&
      !linkFilteredCard.linkText.includes('Second') &&
      linkFilteredCard.linkText.length < linkCard.linkText.length &&
      linkFilteredLength > 0 &&
      linkFilteredLength < withNotesLength &&
      linkFilteredCard.circuitChips.map((chip) => chip.pressed).join('|') === 'true|false|true' &&
      !linkFilteredCard.includeAllHidden &&
      linkFilteredCard.linkQr,
    JSON.stringify({ size: linkFilteredCard.fileSize, link: linkFilteredCard.linkText }),
  );
  await page.click('#shareCircuitsAll');
  await idle();
  const linkRestoredCard = await readShareCard();
  check(
    'Include all brings the excluded circuit back into the link preview',
    linkRestoredCard.linkText === linkCard.linkText &&
      linkRestoredCard.circuitChips.every((chip) => chip.pressed === 'true') &&
      linkRestoredCard.includeAllHidden &&
      linkRestoredCard.copyShown &&
      linkRestoredCard.linkQr,
    JSON.stringify({ chips: linkRestoredCard.circuitChips, link: linkRestoredCard.linkText }),
  );
  await page.evaluate(() => {
    window.__copiedLink = null;
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text) => {
          window.__copiedLink = text;
        },
      },
      configurable: true,
    });
  });
  await page.click('#shareCopyBtn');
  await page.waitForFunction(() => window.__copiedLink !== null, { timeout: 4000 });
  const copyLinkResult = await page.evaluate(() => {
    const toast = document.getElementById('toast');
    return {
      link: window.__copiedLink,
      text: document.getElementById('toastText').textContent,
      on: toast.classList.contains('is-on'),
      inShareCard: toast.closest('#shareCard')?.id === 'shareCard',
    };
  });
  check(
    'Copy link copies the previewed URL and confirms with a toast over the share card',
    copyLinkResult.link === linkCard.linkText &&
      copyLinkResult.text === 'Link copied.' &&
      copyLinkResult.on &&
      copyLinkResult.inShareCard,
    JSON.stringify(copyLinkResult),
  );
  await page.evaluate(() => {
    delete navigator.clipboard;
    document.getElementById('toast').classList.remove('is-on');
  });
  await page.click('#shareCard [data-share-notes="false"]');
  await idle();
  const linkNoNotesCard = await readShareCard();
  const noNotesLength = linkLengthIn(linkNoNotesCard.fileSize);
  check(
    'Link without notes previews the same pins with the notes left out',
    linkNoNotesCard.linkShown &&
      /left out/.test(linkNoNotesCard.hint) &&
      /^Link length: \d+ characters$/.test(linkNoNotesCard.fileSize) &&
      noNotesLength > 0 &&
      noNotesLength < withNotesLength &&
      linkNoNotesCard.linkText.includes('#u=') &&
      !linkNoNotesCard.linkText.includes('First') &&
      !linkNoNotesCard.linkText.includes('Second') &&
      !linkNoNotesCard.linkText.includes('Third') &&
      linkNoNotesCard.linkText.length < linkCard.linkText.length &&
      linkNoNotesCard.linkQr &&
      linkNoNotesCard.linkQrLabel.includes('without notes'),
    JSON.stringify({ hint: linkNoNotesCard.hint, size: linkNoNotesCard.fileSize, link: linkNoNotesCard.linkText }),
  );
  await page.click('#shareGoBtn');
  await page.waitForFunction(() => window.__shared !== null, { timeout: 4000 });
  const col_shared = await page.evaluate(() => {
    const data = window.__shared;
    const hash = data.url.split('#')[1] || '';
    return {
      pins: hash
        .split('&')
        .filter((part) => /^[a-z]=/.test(part))
        .reduce((count, part) => count + (part.split('=')[1] || '').split(';').filter(Boolean).length, 0),
      hasNotes: /First|Second|Third/.test(hash),
      text: data.text,
      open: document.getElementById('collections').open,
      cardOpen: document.getElementById('shareCard').open,
    };
  });
  check(
    'sharing a link without notes returns to Share & save with the stripped link',
    col_shared.open &&
      !col_shared.cardOpen &&
      col_shared.pins === 3 &&
      !col_shared.hasNotes &&
      col_shared.text === '3 pins on The Climbing Works plan',
    JSON.stringify(col_shared),
  );

  await rowAction(page, '.collec.is-current', 'collec__share');
  await page.waitForSelector('#shareCard[open]');
  await idle();
  const rememberedCard = await readShareCard();
  check(
    'the share card remembers the last setup for that collection',
    rememberedCard.tabs.map((tab) => tab.pressed).join('|') === 'false|false|true' &&
      rememberedCard.notes.map((note) => note.pressed).join('|') === 'false|true' &&
      rememberedCard.go === 'Share link' &&
      rememberedCard.circuitChips.length === 3 &&
      rememberedCard.circuitChips.every((chip) => chip.pressed === 'true') &&
      rememberedCard.includeAllHidden,
    JSON.stringify({
      tabs: rememberedCard.tabs,
      notes: rememberedCard.notes,
      go: rememberedCard.go,
      chips: rememberedCard.circuitChips,
    }),
  );
  await page.click('#shareCard [data-share-close]');
  await idle();

  await page.click('#newCollectionBtn');
  await idle();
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
  check(
    'New collection asks for a name before adding anything',
    col_prompt.shown &&
      col_prompt.focused &&
      col_prompt.selected &&
      col_prompt.value === 'New collection' &&
      col_prompt.count === 1 &&
      col_prompt.sheetOpen,
    JSON.stringify(col_prompt),
  );

  /* the Collections sheet (used by the README) */
  await shot('saved.png');

  await page.keyboard.press('Backspace');
  await page.keyboard.press('Enter');
  await idle();
  const col_blank = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    return {
      shown: !document.getElementById('newCollectionForm').hidden,
      status: document.getElementById('collectionsStatusText').textContent,
      count: store.items.length,
    };
  });
  check(
    'an empty name keeps the prompt open',
    col_blank.shown && /name/i.test(col_blank.status) && col_blank.count === 1,
    JSON.stringify(col_blank),
  );

  await page.type('#newCollectionName', 'Project board');
  await page.keyboard.press('Enter');
  await idle();
  const col_created = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    const current = store.items.find((entry) => entry.id === store.current) || {};
    return {
      names: store.items.map((entry) => entry.name),
      currentName: current.name,
      currentCreatedAt: current.createdAt,
      pins: document.querySelectorAll('.pin').length,
      hash: location.hash,
      open: document.getElementById('collections').open,
      docTitle: document.title,
    };
  });
  check(
    'New collection adds the named empty one and opens it',
    col_created.names.length === 2 &&
      col_created.currentName === 'Project board' &&
      col_created.pins === 0 &&
      col_created.currentCreatedAt > 0 &&
      col_created.docTitle === 'Project board — Works Pins',
    JSON.stringify(col_created),
  );
  check('the new collection clears the link', col_created.hash === '', col_created.hash);
  check('choosing a collection closes the sheet', !col_created.open);

  const boardNoteMade = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    const current = store.items.find((entry) => entry.id === store.current);
    return {
      noteShown: !document.getElementById('boardNote').hidden,
      name: document.getElementById('boardName').textContent,
      tag: document.getElementById('boardName').tagName,
      aria: document.getElementById('boardName').getAttribute('aria-label'),
      created: document.getElementById('boardCreated').textContent,
      createdHidden: document.getElementById('boardCreated').hidden,
      expected: `Made ${new Date(current.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · Empty`,
      createdAt: current.createdAt,
    };
  });
  check(
    'the current collection card shows when the collection was made and its pin count',
    boardNoteMade.noteShown &&
      boardNoteMade.name === 'Project board' &&
      boardNoteMade.tag === 'BUTTON' &&
      boardNoteMade.aria === 'Rename collection: Project board' &&
      !boardNoteMade.createdHidden &&
      boardNoteMade.created === boardNoteMade.expected,
    JSON.stringify(boardNoteMade),
  );
  await page.click('#boardName');
  await idle();
  const boardRenameOpen = await page.evaluate(() => {
    const input = document.getElementById('boardNameInput');
    return {
      shown: !input.hidden,
      titleHidden: document.getElementById('boardName').hidden,
      focused: document.activeElement === input,
      selected: input.selectionStart === 0 && input.selectionEnd === input.value.length,
      value: input.value,
    };
  });
  check(
    'clicking the collection title edits it in place',
    boardRenameOpen.shown &&
      boardRenameOpen.titleHidden &&
      boardRenameOpen.focused &&
      boardRenameOpen.selected &&
      boardRenameOpen.value === 'Project board',
    JSON.stringify(boardRenameOpen),
  );
  await page.click('#boardNameInput', { count: 3 });
  await page.type('#boardNameInput', 'Sunday project');
  await page.keyboard.press('Enter');
  await idle();
  const boardRenamed = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    const current = store.items.find((entry) => entry.id === store.current);
    return {
      storeName: current.name,
      createdAt: current.createdAt,
      title: document.getElementById('boardName').textContent,
      titleHidden: document.getElementById('boardName').hidden,
      inputHidden: document.getElementById('boardNameInput').hidden,
      created: document.getElementById('boardCreated').textContent,
      focus: document.activeElement.id,
      toast: document.getElementById('toastText').textContent,
    };
  });
  check(
    'renaming from the collection card keeps the date and stores the new name',
    boardRenamed.storeName === 'Sunday project' &&
      boardRenamed.createdAt === boardNoteMade.createdAt &&
      boardRenamed.title === 'Sunday project' &&
      !boardRenamed.titleHidden &&
      boardRenamed.inputHidden &&
      boardRenamed.created === boardNoteMade.expected &&
      boardRenamed.focus === 'boardName' &&
      /Renamed to “Sunday project”/.test(boardRenamed.toast),
    JSON.stringify(boardRenamed),
  );
  const renameUndoShown = await page.evaluate(() => ({
    hidden: document.getElementById('toastAction').hidden,
    label: document.getElementById('toastAction').textContent,
  }));
  check(
    'the rename toast offers Undo',
    !renameUndoShown.hidden && renameUndoShown.label === 'Undo',
    JSON.stringify(renameUndoShown),
  );
  await page.click('#toastAction');
  await idle();
  const renameUndone = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    const current = store.items.find((entry) => entry.id === store.current);
    return {
      storeName: current.name,
      title: document.getElementById('boardName').textContent,
      created: document.getElementById('boardCreated').textContent,
      toast: document.getElementById('toastText').textContent,
    };
  });
  check(
    'Undo on the rename toast restores the previous collection name',
    renameUndone.storeName === 'Project board' &&
      renameUndone.title === 'Project board' &&
      renameUndone.created === boardNoteMade.expected &&
      /Renamed to “Project board”/.test(renameUndone.toast),
    JSON.stringify(renameUndone),
  );

  await page.click('#savedBtn');
  await page.waitForSelector('#collections[open]');
  await idle();
  await page.evaluate(() => {
    window.__shared = null;
    Object.defineProperty(navigator, 'share', {
      value: async (data) => {
        window.__shared = data;
      },
      configurable: true,
    });
  });
  await rowAction(page, '.collec:not(.is-current)', 'collec__share');
  await page.waitForSelector('#shareCard[open]');
  await idle();
  const otherDefault = await readShareCard();
  check(
    'another saved collection uses its own remembered share setup',
    otherDefault.tabs.map((tab) => tab.pressed).join('|') === 'false|false|true' &&
      otherDefault.notes.map((note) => note.pressed).join('|') === 'false|true' &&
      otherDefault.circuitChips.every((chip) => chip.pressed === 'true'),
    JSON.stringify({ tabs: otherDefault.tabs, notes: otherDefault.notes }),
  );
  await page.click('#shareCard [data-share-tab="link"]');
  await idle();
  await page.click('#shareGoBtn');
  await page.waitForFunction(() => window.__shared !== null, { timeout: 4000 });
  const col_otherShared = await page.evaluate(() => {
    const data = window.__shared;
    const hash = data.url.split('#')[1] || '';
    return {
      pins: hash
        .split('&')
        .filter((part) => /^[a-z]=/.test(part))
        .reduce((count, part) => count + (part.split('=')[1] || '').split(';').filter(Boolean).length, 0),
      currentPins: document.querySelectorAll('.pin').length,
    };
  });
  check(
    'sharing another saved collection carries its own pins',
    col_otherShared.pins === 3 && col_otherShared.currentPins === 0,
    JSON.stringify(col_otherShared),
  );
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
  });
  await rowAction(page, '.collec:not(.is-current)', 'collec__share');
  await page.waitForSelector('#shareCard[open]');
  await idle();
  await page.click('#shareCard [data-share-tab="link"]');
  await idle();
  await page.click('#shareGoBtn');
  await page.waitForFunction(
    () =>
      /Link copied/.test(document.getElementById('toastText').textContent) &&
      document.getElementById('toast').classList.contains('is-on'),
    { timeout: 4000 },
  );
  const col_shareCopied = await page.evaluate(() => {
    const toast = document.getElementById('toast');
    return {
      text: document.getElementById('toastText').textContent,
      on: toast.classList.contains('is-on'),
      background: getComputedStyle(toast).backgroundColor,
      status: document.getElementById('collectionsStatusText').textContent,
    };
  });
  check(
    'saved share falls back to copying with a dark toast confirmation',
    /Link copied/.test(col_shareCopied.text) &&
      col_shareCopied.on &&
      col_shareCopied.background === 'rgb(20, 21, 23)' &&
      col_shareCopied.status === '',
    JSON.stringify(col_shareCopied),
  );

  await page.click('.collec.is-current .collec__inline .collec__rename-act');
  await idle();
  const col_renaming = await page.evaluate(() => {
    const input = document.querySelector('.collec__rename');
    return { present: Boolean(input), focused: document.activeElement === input };
  });
  check('rename happens in the row itself', col_renaming.present && col_renaming.focused, JSON.stringify(col_renaming));

  await page.click('.collec__rename', { count: 3 });
  await page.type('.collec__rename', 'Sunday session');
  await page.keyboard.press('Enter');
  await idle();
  const col_named = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null').items.map((entry) => entry.name),
  );
  check('the typed name is kept', col_named.includes('Sunday session'), JSON.stringify(col_named));

  /* A name too long to share its line with the buttons tucks them behind ⋯. */
  await page.click('.collec.is-current .collec__inline .collec__rename-act');
  await idle();
  await page.click('.collec__rename', { count: 3 });
  await page.type('.collec__rename', 'W'.repeat(40));
  await page.keyboard.press('Enter');
  await idle();
  const col_compact = await page.evaluate(() => {
    const row = document.querySelector('.collec.is-current');
    const inline = row.querySelector('.collec__inline');
    const more = row.querySelector('.collec__more');
    return {
      moreShown: getComputedStyle(more).display !== 'none',
      inlineHidden: getComputedStyle(inline).display === 'none',
    };
  });
  check(
    'when the name leaves no room, actions tuck behind the more button',
    col_compact.moreShown && col_compact.inlineHidden,
    JSON.stringify(col_compact),
  );
  await page.click('.collec.is-current .collec__more');
  await idle();
  const col_tucked = await page.evaluate(() => {
    const menu = document.querySelector('.collec.is-current .collec__menu');
    return {
      shown: Boolean(menu) && getComputedStyle(menu).display !== 'none',
      actions: [...(menu ? menu.querySelectorAll('.collec__act') : [])].map((b) => b.textContent.trim()),
    };
  });
  check(
    'the more button opens the tucked-away actions',
    col_tucked.shown && col_tucked.actions.join('|') === 'Share|Rename|Delete',
    JSON.stringify(col_tucked),
  );
  await page.click('.collec.is-current .collec__more');
  await idle();

  /* Opening another collection replaces the board; nothing is lost, because the
   one being left was already saved. */
  await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.collec')];
    const other = rows.find((el) => !el.classList.contains('is-current'));
    other.querySelector('.collec__body').click();
  });
  await idle();
  const col_switched = await page.evaluate(() => ({
    pins: document.querySelectorAll('.pin').length,
    hash: location.hash,
    open: document.getElementById('collections').open,
  }));
  check('opening a collection loads its pins', col_switched.pins === 3, JSON.stringify(col_switched));
  check('the link follows the collection', /#[a-z]=/.test(col_switched.hash), col_switched.hash);
  check('the sheet closes once a collection is open', !col_switched.open);

  await page.click('#savedBtn');
  await page.waitForSelector('#collections[open]');
  await idle();
  await page.click('#duplicateBtn');
  await idle();
  const col_copied = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    const current = store.items.find((entry) => entry.id === store.current);
    return { count: store.items.length, name: current.name, pins: current.pins.length };
  });
  check(
    'Duplicate copies the current collection',
    col_copied.count === 3 && / copy$/.test(col_copied.name) && col_copied.pins === 3,
    JSON.stringify(col_copied),
  );

  await page.click('#savedBtn');
  await page.waitForSelector('#collections[open]');
  await idle();
  const col_beforeDelete = await page.evaluate(() => {
    const row = document.querySelector('.collec.is-current');
    const button = row.querySelector('.collec__inline .collec__delete');
    const compact = row.classList.contains('is-compact');
    return {
      compact,
      width: compact || !button ? 0 : Math.round(button.getBoundingClientRect().width),
    };
  });
  await rowAction(page, '.collec.is-current', 'collec__delete');
  await idle();
  const col_armedDelete = await page.evaluate(() => {
    const row = document.querySelector('.collec.is-current');
    const button = [...row.querySelectorAll('.collec__delete')].find(
      (candidate) => candidate.getClientRects().length > 0,
    );
    const menu = row.querySelector('.collec__menu');
    return {
      text: button ? button.textContent : '',
      rows: document.querySelectorAll('.collec').length,
      compact: row.classList.contains('is-compact'),
      width: button ? Math.round(button.getBoundingClientRect().width) : 0,
      menuShown: Boolean(menu) && getComputedStyle(menu).display !== 'none',
    };
  });
  /* Arming Delete must not change the row's width enough to swap layouts. */
  const deleteLayoutKept = col_beforeDelete.compact
    ? col_armedDelete.compact && col_armedDelete.menuShown
    : !col_armedDelete.compact && col_armedDelete.width === col_beforeDelete.width;
  check(
    'deleting a collection asks first without changing the row layout',
    col_armedDelete.text === 'Delete?' && col_armedDelete.rows === 3 && deleteLayoutKept,
    JSON.stringify({ before: col_beforeDelete, after: col_armedDelete }),
  );

  await rowAction(page, '.collec.is-current', 'collec__delete');
  await idle();
  const col_deleted = await page.evaluate(() => ({
    rows: document.querySelectorAll('.collec').length,
    status: document.getElementById('collectionsStatusText').textContent,
  }));
  check(
    'confirming deletes the collection',
    col_deleted.rows === 2 && /Deleted/.test(col_deleted.status),
    JSON.stringify(col_deleted),
  );

  await page.click('#collectionsUndo');
  await idle();
  const col_undeleted = await page.evaluate(() => ({
    rows: document.querySelectorAll('.collec').length,
    status: document.getElementById('collectionsStatusText').textContent,
  }));
  check(
    'undo restores the deleted collection',
    col_undeleted.rows === 3 && /Restored/.test(col_undeleted.status),
    JSON.stringify(col_undeleted),
  );

  /* Older collections include the year so dates are not ambiguous. */
  const oldDate = await page.evaluate(() => {
    const when = new Date(2020, 5, 15, 12).getTime();
    const key = 'pinboard.collections.v1';
    const store = JSON.parse(localStorage.getItem(key) || 'null');
    for (const entry of store.items) entry.createdAt = when;
    localStorage.setItem(key, JSON.stringify(store));
    const full = new Date(when).toLocaleDateString('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    return {
      label: new Date(when).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
      full,
    };
  });
  await page.evaluate(() => {
    window.dispatchEvent(new StorageEvent('storage', { key: 'pinboard.collections.v1' }));
  });
  await idle();
  if (!(await page.evaluate(() => document.getElementById('collections').open))) {
    await page.click('#savedBtn');
    await page.waitForSelector('#collections[open]');
    await idle();
  }
  const oldBoard = await page.evaluate(() => {
    const meta = document.getElementById('boardCreated');
    return { text: meta.textContent, title: meta.title };
  });
  const oldRow = await page.evaluate(() => {
    const meta = document.querySelector('.collec.is-current .collec__meta');
    return { text: meta.textContent, title: meta.title };
  });
  check(
    'dates from another year show the year on the board card and in Saved',
    oldBoard.text.includes(oldDate.label) &&
      oldRow.text.includes(oldDate.label) &&
      oldBoard.title.includes(oldDate.full) &&
      oldRow.title.includes(oldDate.full),
    JSON.stringify({ oldBoard, oldRow, label: oldDate.label, full: oldDate.full }),
  );

  /* A long Saved list opens with the current collection in view, and an import
     that rebuilds the list keeps it there. */
  await resetBoard();
  const longSeedName = (index) => `Collection ${String(index + 1).padStart(2, '0')} ${'x'.repeat(25)}`;
  await page.evaluate(
    (names) => {
      const now = Date.now();
      const items = Array.from({ length: 12 }, (_, i) => ({
        id: `seed-${i}`,
        name: names[i],
        savedAt: i === 10 ? now - 5 * 60000 : 100 + i,
        createdAt: 200 + i,
        pins: [],
      }));
      localStorage.setItem('pinboard.collections.v1', JSON.stringify({ current: 'seed-10', items }));
    },
    Array.from({ length: 12 }, (_, i) => longSeedName(i)),
  );
  await page.goto(url, { waitUntil: 'load' });
  await idle();
  await page.evaluate(() => {
    window.__savedStatusReal = {
      setInterval: window.setInterval,
      clearInterval: window.clearInterval,
      now: Date.now,
    };
    window.__savedStatusBase = window.__savedStatusReal.now();
    window.__savedStatusTick = null;
    Date.now = () => window.__savedStatusBase;
    window.setInterval = (fn, ms) => {
      window.__savedStatusTick = { fn, ms };
      return 4242;
    };
    window.clearInterval = () => {};
  });
  await page.click('#savedBtn');
  await page.waitForSelector('#collections[open]');
  await idle();
  const savedStatusTimed = await page.evaluate(() => ({
    text: document.getElementById('collectionsSaved').textContent,
    interval: window.__savedStatusTick?.ms || 0,
    tick: typeof window.__savedStatusTick?.fn === 'function',
  }));
  await page.evaluate(() => {
    window.__savedStatusBase += 60000;
    window.__savedStatusTick.fn();
  });
  const savedStatusRefreshed = await page.evaluate(() => document.getElementById('collectionsSaved').textContent);
  check(
    'the saved line counts minutes and refreshes while the sheet stays open',
    savedStatusTimed.text === 'Saved 5 minutes ago' &&
      savedStatusTimed.interval === 30000 &&
      savedStatusTimed.tick &&
      savedStatusRefreshed === 'Saved 6 minutes ago',
    JSON.stringify({ savedStatusTimed, savedStatusRefreshed }),
  );
  await page.evaluate(() => {
    Date.now = window.__savedStatusReal.now;
    window.setInterval = window.__savedStatusReal.setInterval;
    window.clearInterval = window.__savedStatusReal.clearInterval;
  });
  const readCurrentRowVisibility = () =>
    page.evaluate(() => {
      const list = document.getElementById('collectionList');
      const current = list.querySelector('.collec.is-current');
      const row = current.getBoundingClientRect();
      const box = list.getBoundingClientRect();
      return {
        name: current.querySelector('.collec__name').textContent,
        scrollTop: Math.round(list.scrollTop),
        scrollable: list.scrollHeight > list.clientHeight,
        visible: row.top >= box.top - 1 && row.bottom <= box.bottom + 1,
        inside: box.top >= 0 && box.bottom <= window.innerHeight,
      };
    });
  const scrolledOnOpen = await readCurrentRowVisibility();
  check(
    'Share & save opens with the current collection scrolled into view',
    scrolledOnOpen.name === longSeedName(10) &&
      scrolledOnOpen.scrollable &&
      scrolledOnOpen.scrollTop > 0 &&
      scrolledOnOpen.visible &&
      scrolledOnOpen.inside,
    JSON.stringify(scrolledOnOpen),
  );
  await page.evaluate(() => {
    const payload = {
      app: 'pin-share',
      version: 2,
      collections: [{ id: 'imported-scroll', name: 'Imported scroll', savedAt: 1, pins: [] }],
    };
    const input = document.getElementById('importFile');
    const file = new File([JSON.stringify(payload)], 'collections.json', { type: 'application/json' });
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForFunction(() => document.querySelectorAll('.collec').length === 13);
  await idle();
  const scrolledAfterImport = await readCurrentRowVisibility();
  check(
    'importing collections while the sheet is open scrolls the current row back into view',
    scrolledAfterImport.name === longSeedName(10) &&
      scrolledAfterImport.scrollable &&
      scrolledAfterImport.scrollTop > 0 &&
      scrolledAfterImport.visible &&
      scrolledAfterImport.inside,
    JSON.stringify(scrolledAfterImport),
  );

  /* Row actions rebuild the list without jumping back to the top. */
  await page.evaluate(() => {
    document.getElementById('collectionList').scrollTop = 40;
  });
  await idle();
  const menuRowStart = await page.evaluate(() => {
    const list = document.getElementById('collectionList');
    const row = [...list.querySelectorAll('.collec')][5];
    const before = Math.round(list.scrollTop);
    const id = row.dataset.id;
    row.querySelector('.collec__more').click();
    return { id, before };
  });
  await idle();
  const menuKeptScroll = await page.evaluate(({ id, before }) => {
    const list = document.getElementById('collectionList');
    const row = [...list.querySelectorAll('.collec')].find((item) => item.dataset.id === id);
    const box = list.getBoundingClientRect();
    const rect = row.getBoundingClientRect();
    return {
      before,
      after: Math.round(list.scrollTop),
      menuShown: Boolean(row.querySelector('.collec__menu')),
      visible: rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1,
    };
  }, menuRowStart);
  check(
    'opening a row menu on a long list keeps its scroll place and the row in view',
    menuKeptScroll.before === 40 &&
      menuKeptScroll.after === menuKeptScroll.before &&
      menuKeptScroll.menuShown &&
      menuKeptScroll.visible,
    JSON.stringify(menuKeptScroll),
  );

  await page.evaluate(({ id }) => {
    const list = document.getElementById('collectionList');
    const row = [...list.querySelectorAll('.collec')].find((item) => item.dataset.id === id);
    row.querySelector('.collec__more').click();
  }, menuRowStart);
  await idle();
  await page.evaluate(({ id }) => {
    const list = document.getElementById('collectionList');
    const row = [...list.querySelectorAll('.collec')].find((item) => item.dataset.id === id);
    row.querySelector('.collec__more').click();
  }, menuRowStart);
  await idle();
  const renameRowStart = await page.evaluate(({ id }) => {
    const list = document.getElementById('collectionList');
    const row = [...list.querySelectorAll('.collec')].find((item) => item.dataset.id === id);
    const before = Math.round(list.scrollTop);
    row.querySelector('.collec__menu .collec__rename-act').click();
    return { id, before };
  }, menuRowStart);
  await idle();
  const renameKeptScroll = await page.evaluate(({ id, before }) => {
    const list = document.getElementById('collectionList');
    const row = [...list.querySelectorAll('.collec')].find((item) => item.dataset.id === id);
    const input = row?.querySelector('.collec__rename');
    const box = list.getBoundingClientRect();
    const rect = row.getBoundingClientRect();
    return {
      before,
      after: Math.round(list.scrollTop),
      hasInput: Boolean(input),
      focused: Boolean(input) && document.activeElement === input,
      visible: rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1,
    };
  }, renameRowStart);
  check(
    'starting a row rename on a long list keeps its scroll place and the field in view',
    renameKeptScroll.before === 40 &&
      renameKeptScroll.after === renameKeptScroll.before &&
      renameKeptScroll.hasInput &&
      renameKeptScroll.focused &&
      renameKeptScroll.visible,
    JSON.stringify(renameKeptScroll),
  );

  /* Escape backs out of row state before closing the sheet. */
  await resetBoard();
  await page.evaluate(() => {
    const now = Date.now();
    const items = [
      {
        id: 'short',
        name: 'Short',
        savedAt: now,
        createdAt: now,
        pins: [{ x: 0.5, y: 0.5, colour: 'blue', number: '1', caption: '' }],
      },
      { id: 'long', name: 'L'.repeat(40), savedAt: now, createdAt: now, pins: [] },
    ];
    localStorage.setItem('pinboard.collections.v1', JSON.stringify({ current: 'short', items }));
  });
  await page.goto(url, { waitUntil: 'load' });
  await idle();
  await page.click('#savedBtn');
  await page.waitForSelector('#collections[open]');
  await idle();
  await page.click('.collec[data-id="short"] .collec__inline .collec__delete');
  await idle();
  const armedBeforeEscape = await page.evaluate(() => {
    const row = document.querySelector('.collec[data-id="short"]');
    const btn = row.querySelector('.collec__inline .collec__delete');
    return { text: btn.textContent, armed: btn.classList.contains('is-armed') };
  });
  await page.keyboard.press('Escape');
  await idle();
  const disarmedAfterEscape = await page.evaluate(() => {
    const row = document.querySelector('.collec[data-id="short"]');
    const btn = row?.querySelector('.collec__inline .collec__delete');
    return {
      open: document.getElementById('collections').open,
      rows: document.querySelectorAll('.collec').length,
      text: btn?.textContent || '',
      armed: btn?.classList.contains('is-armed') || false,
      focused: document.activeElement === btn,
    };
  });
  check(
    'Escape disarms Delete and keeps the sheet open, then a second Escape closes it',
    armedBeforeEscape.text === 'Delete?' &&
      armedBeforeEscape.armed &&
      disarmedAfterEscape.open &&
      disarmedAfterEscape.rows === 2 &&
      disarmedAfterEscape.text === 'Delete' &&
      !disarmedAfterEscape.armed &&
      disarmedAfterEscape.focused,
    JSON.stringify({ armedBeforeEscape, disarmedAfterEscape }),
  );
  await page.keyboard.press('Escape');
  await idle();
  check(
    'Escape with no row state closes the sheet',
    !(await page.evaluate(() => document.getElementById('collections').open)),
  );

  await page.click('#savedBtn');
  await page.waitForSelector('#collections[open]');
  await idle();
  await page.click('.collec[data-id="long"] .collec__more');
  await idle();
  const menuBeforeEscape = await page.evaluate(() => {
    const row = document.querySelector('.collec[data-id="long"]');
    return {
      compact: row.classList.contains('is-compact'),
      menu: Boolean(row.querySelector('.collec__menu')),
      expanded: row.querySelector('.collec__more').getAttribute('aria-expanded'),
    };
  });
  await page.keyboard.press('Escape');
  await idle();
  const menuAfterEscape = await page.evaluate(() => {
    const row = document.querySelector('.collec[data-id="long"]');
    const more = row?.querySelector('.collec__more');
    return {
      open: document.getElementById('collections').open,
      menu: Boolean(row?.querySelector('.collec__menu')),
      expanded: more?.getAttribute('aria-expanded') || '',
      focused: document.activeElement === more,
    };
  });
  check(
    'Escape closes an open row menu first and returns focus to its button',
    menuBeforeEscape.compact &&
      menuBeforeEscape.menu &&
      menuBeforeEscape.expanded === 'true' &&
      menuAfterEscape.open &&
      !menuAfterEscape.menu &&
      menuAfterEscape.expanded === 'false' &&
      menuAfterEscape.focused,
    JSON.stringify({ menuBeforeEscape, menuAfterEscape }),
  );
  await page.keyboard.press('Escape');
  await idle();

  /* The About card swaps Share & save in place and comes back where it was. */
  await resetBoard();
  await page.evaluate(() => {
    const now = Date.now();
    const items = Array.from({ length: 12 }, (_, i) => ({
      id: `about-${i}`,
      name: `Collection ${String(i + 1).padStart(2, '0')} ${'z'.repeat(25)}`,
      savedAt: now,
      createdAt: now,
      pins: [],
    }));
    localStorage.setItem('pinboard.collections.v1', JSON.stringify({ current: 'about-10', items }));
  });
  await page.goto(url, { waitUntil: 'load' });
  await idle();
  await page.click('#savedBtn');
  await page.waitForSelector('#collections[open]');
  await idle();
  await page.evaluate(() => {
    document.getElementById('collectionList').scrollTop = 40;
  });
  await idle();
  const aboutEntry = await page.evaluate(() => {
    const btn = document.getElementById('aboutBtn');
    return {
      text: btn.textContent,
      inFooter: Boolean(btn.closest('.collections__about')),
      afterFiles: Boolean(btn.closest('.sheet')?.lastElementChild?.classList.contains('collections__about')),
      mainShown: !document.getElementById('collectionsView').hidden,
      aboutHidden: document.getElementById('aboutView').hidden,
    };
  });
  await page.click('#aboutBtn');
  await idle();
  const aboutOpen = await page.evaluate(() => {
    const dialog = document.getElementById('collections');
    const about = document.getElementById('aboutView');
    return {
      open: dialog.open,
      mainHidden: document.getElementById('collectionsView').hidden,
      aboutShown: !about.hidden,
      label: dialog.getAttribute('aria-labelledby'),
      title: document.getElementById('aboutTitle').textContent,
      eyebrow: about.querySelector('.eyebrow').textContent,
      back: Boolean(document.getElementById('aboutBackBtn')),
      close: Boolean(about.querySelector('[data-collections-close]')),
      focusedBack: document.activeElement === document.getElementById('aboutBackBtn'),
      lead: about.querySelector('.about__lead').textContent,
      points: [...about.querySelectorAll('.about__points li')].map((li) => li.textContent),
      credit: about.querySelector('.about__credit').textContent,
    };
  });
  check(
    'About Works Pins at the foot of Share & save swaps the sheet for a minimal about card',
    aboutEntry.text === 'About Works Pins' &&
      aboutEntry.inFooter &&
      aboutEntry.afterFiles &&
      aboutEntry.mainShown &&
      aboutEntry.aboutHidden &&
      aboutOpen.open &&
      aboutOpen.mainHidden &&
      aboutOpen.aboutShown &&
      aboutOpen.label === 'aboutTitle' &&
      aboutOpen.title === 'Works Pins' &&
      aboutOpen.eyebrow === 'About' &&
      aboutOpen.back &&
      aboutOpen.close &&
      aboutOpen.focusedBack,
    JSON.stringify({ aboutEntry, aboutOpen }),
  );
  check(
    'the about card says what the app is and how sharing and saving work',
    /^Pins in the link\./.test(aboutOpen.lead) &&
      aboutOpen.points.length === 3 &&
      aboutOpen.points.every((text) => /^[^.]+\./.test(text)) &&
      /link carries the pins/i.test(aboutOpen.points[0]) &&
      /browser/i.test(aboutOpen.points[1]) &&
      /QR code/i.test(aboutOpen.points[2]) &&
      /Unofficial project/.test(aboutOpen.credit) &&
      /not affiliated with The Climbing Works/.test(aboutOpen.credit),
    JSON.stringify({ lead: aboutOpen.lead, points: aboutOpen.points, credit: aboutOpen.credit }),
  );
  await shot('about.png');
  await page.keyboard.press('Escape');
  await idle();
  const aboutEscaped = await page.evaluate(() => {
    const dialog = document.getElementById('collections');
    const list = document.getElementById('collectionList');
    return {
      open: dialog.open,
      mainShown: !document.getElementById('collectionsView').hidden,
      aboutHidden: document.getElementById('aboutView').hidden,
      label: dialog.getAttribute('aria-labelledby'),
      focusedAbout: document.activeElement === document.getElementById('aboutBtn'),
      scroll: Math.round(list.scrollTop),
    };
  });
  check(
    'Escape backs out of About to Share & save where the list was left',
    aboutEscaped.open &&
      aboutEscaped.mainShown &&
      aboutEscaped.aboutHidden &&
      aboutEscaped.label === 'collectionsTitle' &&
      aboutEscaped.focusedAbout &&
      aboutEscaped.scroll === 40,
    JSON.stringify(aboutEscaped),
  );
  await page.click('#aboutBtn');
  await idle();
  await page.click('#aboutBackBtn');
  await idle();
  const aboutBack = await page.evaluate(() => ({
    open: document.getElementById('collections').open,
    mainShown: !document.getElementById('collectionsView').hidden,
    aboutHidden: document.getElementById('aboutView').hidden,
    focusedAbout: document.activeElement === document.getElementById('aboutBtn'),
  }));
  check(
    'Back returns to Share & save and keeps the sheet open',
    aboutBack.open && aboutBack.mainShown && aboutBack.aboutHidden && aboutBack.focusedAbout,
    JSON.stringify(aboutBack),
  );
  await page.evaluate(() => {
    document.querySelector('.collec .collec__more').click();
  });
  await idle();
  await page.click('#aboutBtn');
  await idle();
  await page.click('#aboutBackBtn');
  await idle();
  const aboutDismissed = await page.evaluate(() => ({
    menu: Boolean(document.querySelector('.collec__menu')),
    rows: document.querySelectorAll('.collec').length,
    open: document.getElementById('collections').open,
  }));
  check(
    'opening About dismisses an open row menu without closing the sheet',
    !aboutDismissed.menu && aboutDismissed.rows === 12 && aboutDismissed.open,
    JSON.stringify(aboutDismissed),
  );
  await page.click('#aboutBtn');
  await idle();
  await page.click('#aboutView [data-collections-close]');
  await idle();
  const aboutClosed = await page.evaluate(() => ({
    open: document.getElementById('collections').open,
    focusedSaved: document.activeElement === document.getElementById('savedBtn'),
  }));
  check(
    'X in About closes the sheet and returns to Saved',
    !aboutClosed.open && aboutClosed.focusedSaved,
    JSON.stringify(aboutClosed),
  );
  await page.click('#savedBtn');
  await page.waitForSelector('#collections[open]');
  await idle();
  const aboutReopened = await page.evaluate(() => ({
    mainShown: !document.getElementById('collectionsView').hidden,
    aboutHidden: document.getElementById('aboutView').hidden,
    label: document.getElementById('collections').getAttribute('aria-labelledby'),
  }));
  check(
    'Saved always reopens the Share & save view',
    aboutReopened.mainShown && aboutReopened.aboutHidden && aboutReopened.label === 'collectionsTitle',
    JSON.stringify(aboutReopened),
  );
  await page.keyboard.press('Escape');
  await idle();
}
