/**
 * Sections 6c-6e: saved collections, files, tab coordination, inheritance and the pin cap.
 *
 * Each suite sets up its own page through h.begin, so it can run alone or in
 * any order.
 */
export async function run(h) {
  const { page, browser, url, resetBoard, shot, cardAction, rowAction, begin, idle, idleOn, check, errors } = h;
  const board = ['5109,4714,murple,24,First', '3100,6200,green,7,Second', '7000,7000,wasp,,Third'].join(';');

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
  await page.waitForFunction(() => window.__shared !== null, { timeout: 4000 });
  const col_shared = await page.evaluate(() => {
    const data = window.__shared;
    const hash = data.url.split('#')[1] || '';
    return {
      pins: (hash.replace(/^pins=/, '').split('&')[0] || '').split(';').filter(Boolean).length,
      text: data.text,
      open: document.getElementById('collections').open,
    };
  });
  check(
    'a saved row shares its board link',
    col_shared.open && col_shared.pins === 3 && col_shared.text === '3 pins on The Climbing Works plan',
    JSON.stringify(col_shared),
  );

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
    };
  });
  check(
    'New collection adds the named empty one and opens it',
    col_created.names.length === 2 &&
      col_created.currentName === 'Project board' &&
      col_created.pins === 0 &&
      col_created.currentCreatedAt > 0,
    JSON.stringify(col_created),
  );
  check('the new collection clears the link', col_created.hash === '', col_created.hash);
  check('choosing a collection closes the sheet', !col_created.open);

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
  await page.waitForFunction(() => window.__shared !== null, { timeout: 4000 });
  const col_otherShared = await page.evaluate(() => {
    const data = window.__shared;
    const hash = data.url.split('#')[1] || '';
    return {
      pins: (hash.replace(/^pins=/, '').split('&')[0] || '').split(';').filter(Boolean).length,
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
  await page.waitForFunction(() => /Link copied/.test(document.getElementById('collectionsStatusText').textContent), {
    timeout: 4000,
  });
  const col_shareCopied = await page.evaluate(() => document.getElementById('collectionsStatusText').textContent);
  check(
    'saved share falls back to copying when there is no share sheet',
    /Link copied/.test(col_shareCopied),
    col_shareCopied,
  );

  await page.click('.collec.is-current .collec__inline .collec__rename-act');
  await idle();
  const col_renaming = await page.evaluate(() => {
    const input = document.querySelector('.collec__rename');
    return { present: Boolean(input), focused: document.activeElement === input };
  });
  check('rename happens in the row itself', col_renaming.present && col_renaming.focused, JSON.stringify(col_renaming));

  await page.click('.collec__rename', { clickCount: 3 });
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
  await page.click('.collec__rename', { clickCount: 3 });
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
  check('the link follows the collection', /pins=/.test(col_switched.hash), col_switched.hash);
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

  /* 6c3 — export and import are buttons in the sheet */
  await page.evaluate(() => document.getElementById('collections').close());
  await resetBoard();
  await page.goto(`${url}#pins=5109,4714,murple,24,Only`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();

  await page.evaluate(() => {
    window.__downloads = [];
    window.__exportBlobs = [];
    const realClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function patched() {
      if (this.download) {
        window.__downloads.push(this.download);
        return;
      }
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
  await idle();
  const col_files = await page.evaluate(() => ({
    buttons: [...document.querySelectorAll('.collections__files button')].map((b) => b.textContent.trim()),
    dialogs: document.querySelectorAll('dialog[open]').length,
  }));
  check(
    'files are plain buttons in the sheet',
    col_files.buttons.join('|') === 'Import…|Export everything' && col_files.dialogs === 1,
    JSON.stringify(col_files),
  );

  await page.click('#exportAllBtn');
  await idle();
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
  check(
    'export everything writes one full file',
    /Exported everything/.test(col_exportedAll.status) &&
      col_exportedAll.files.join('|') === 'pin-share-all.json' &&
      col_exportedAll.dialogs === 1 &&
      col_exportedAll.payload.collections.length === 1 &&
      col_exportedAll.payload.board.length === 1 &&
      col_exportedAll.payload.prefs.labels === true,
    JSON.stringify({ status: col_exportedAll.status, files: col_exportedAll.files, dialogs: col_exportedAll.dialogs }),
  );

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
    await idle();
  };

  await col_sendFile({
    app: 'pin-share',
    version: 2,
    collections: [
      {
        id: 'imp1',
        name: 'Imported one',
        savedAt: 1,
        pins: [{ x: 0.2, y: 0.2, colour: 'green', number: '5', caption: '' }],
      },
      { id: 'imp2', name: 'Imported two', savedAt: 2, pins: [{ x: 0.3, y: 0.3, colour: '', number: '', caption: '' }] },
    ],
  });
  const col_importedNames = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null').items.map((entry) => entry.name),
  );
  check(
    'import merges the collections in the file',
    col_importedNames.length === 2 &&
      col_importedNames.includes('Imported one') &&
      col_importedNames.includes('Imported two'),
    JSON.stringify(col_importedNames),
  );

  /* The old `sets` shape still reads, so files exported before the rename import. */
  await resetBoard();
  await col_sendFile({
    app: 'pin-share',
    version: 1,
    sets: [
      {
        id: 'old1',
        name: 'From an old file',
        savedAt: 3,
        pins: [{ x: 0.4, y: 0.4, colour: 'red', number: '9', caption: '' }],
      },
    ],
  });
  const col_legacyNames = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null').items.map((entry) => entry.name),
  );
  check(
    'an old sets file still imports',
    col_legacyNames.includes('From an old file'),
    JSON.stringify(col_legacyNames),
  );

  /* A file that also carries a board opens it as a collection of its own. */
  await resetBoard();
  await col_sendFile({
    app: 'pin-share',
    version: 2,
    collections: [
      {
        id: 'imp3',
        name: 'Imported three',
        savedAt: 3,
        pins: [{ x: 0.4, y: 0.4, colour: 'red', number: '9', caption: '' }],
      },
    ],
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
  check(
    'import brings in the board and settings too',
    col_importedAll.names.includes('Imported three') &&
      col_importedAll.names.includes('Imported collection') &&
      /wasp,7/.test(col_importedAll.hash) &&
      col_importedAll.labelsPressed === 'false' &&
      col_importedAll.mode === 'dot',
    JSON.stringify(col_importedAll),
  );

  /* Put the display preferences back: tiny → full, and labels on again. */
  await page.evaluate(() => {
    while (document.getElementById('pinSizeBtn').dataset.mode !== 'pin') {
      document.getElementById('pinSizeBtn').click();
    }
  });
  await page.click('#labelsBtn');
  await idle();

  /* 6c3b - importing a changed collection under the same id keeps both versions */
  await resetBoard();
  const importOne = (caption) =>
    page.evaluate((text) => {
      const payload = {
        app: 'pin-share',
        version: 2,
        collections: [
          {
            id: 'same-id',
            name: 'Sunday',
            savedAt: 1,
            pins: [{ x: 0.4, y: 0.4, colour: 'red', number: '9', caption: text }],
          },
        ],
      };
      const input = document.getElementById('importFile');
      const file = new File([JSON.stringify(payload)], 'collections.json', { type: 'application/json' });
      const dt = new DataTransfer();
      dt.items.add(file);
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, caption);
  await importOne('First version');
  await idle();
  await importOne('Second version');
  await idle();
  const conflictImported = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    return {
      names: store.items.map((entry) => entry.name),
      captions: store.items.map((entry) => entry.pins[0]?.caption),
      ids: store.items.map((entry) => entry.id),
      status: document.getElementById('collectionsStatusText').textContent,
    };
  });
  check(
    'a changed collection under a held id is kept as an imported copy',
    conflictImported.names.includes('Sunday') &&
      conflictImported.names.includes('Sunday (imported)') &&
      conflictImported.captions.includes('First version') &&
      conflictImported.captions.includes('Second version') &&
      new Set(conflictImported.ids).size === 2,
    JSON.stringify(conflictImported),
  );
  check(
    'the import result says the changed version became an imported copy',
    /imported copy/.test(conflictImported.status),
    conflictImported.status,
  );

  await importOne('Second version');
  await idle();
  const conflictAgain = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    return {
      count: store.items.length,
      status: document.getElementById('collectionsStatusText').textContent,
    };
  });
  check(
    'importing the same changed file again makes no further copy',
    conflictAgain.count === 2 && /already here/.test(conflictAgain.status),
    JSON.stringify(conflictAgain),
  );

  /* 6c4 - a full collection list refuses new work, never evicts, and says so */
  await resetBoard();
  const fullIds = await page.evaluate(() => {
    const items = Array.from({ length: 25 }, (_, i) => ({
      id: `full${i}`,
      name: `Kept ${i}`,
      savedAt: 1,
      pins: [{ x: 0.5, y: 0.5, colour: 'blue', number: String(i + 1), caption: 'Kept' }],
    }));
    localStorage.setItem('pinboard.collections.v1', JSON.stringify({ current: 'full0', items }));
    return items.map((entry) => entry.id);
  });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await page.click('#savedBtn');
  await page.waitForSelector('#collections[open]');
  await idle();
  await page.click('#newCollectionBtn');
  await idle();
  await page.click('#newCollectionYes');
  await idle();
  const fullNew = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    return {
      status: document.getElementById('collectionsStatusText').textContent,
      ids: store.items.map((entry) => entry.id),
      current: store.current,
      rows: document.querySelectorAll('.collec').length,
    };
  });
  check(
    'a full list refuses a new collection instead of dropping the oldest',
    fullNew.ids.length === 25 && JSON.stringify(fullNew.ids) === JSON.stringify(fullIds) && fullNew.rows === 25,
    JSON.stringify(fullNew.ids),
  );
  check(
    'the refusal says why and leaves the current collection alone',
    /25 collections/.test(fullNew.status) && fullNew.current === 'full0',
    fullNew.status,
  );

  await page.goto(`${url}#pins=7000,7000,wasp,7,From+a+link`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  const fullLink = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    return {
      ids: store.items.map((entry) => entry.id),
      shown: document.getElementById('spotCaption').textContent,
      warning: document.getElementById('savedBtn').classList.contains('has-warning'),
    };
  });
  check(
    'a link at the limit still opens without evicting a saved collection',
    JSON.stringify(fullLink.ids) === JSON.stringify(fullIds) && fullLink.shown === 'From a link',
    JSON.stringify(fullLink.ids),
  );
  check('the unsaved link board marks Saved as needing attention', fullLink.warning);

  await page.click('#savedBtn');
  await page.waitForSelector('#collections[open]');
  await idle();
  const fullSheet = await page.evaluate(() => ({
    warningShown: !document.getElementById('collectionsWarning').hidden,
    warning: document.getElementById('collectionsWarning').textContent,
  }));
  check(
    'the sheet explains why the board is not in Saved',
    fullSheet.warningShown && /full/.test(fullSheet.warning),
    fullSheet.warning,
  );

  /* Delete one collection, then edit the link's board: it now has room to save. */
  await rowAction(page, '.collec', 'collec__delete');
  await idle();
  await rowAction(page, '.collec', 'collec__delete');
  await idle();
  await page.keyboard.press('Escape');
  await idle();
  await cardAction(page, 'editBtn');
  await page.waitForSelector('#composer[open]');
  await page.click('#savePin');
  await idle();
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
  check(
    'the link board saves once a collection was removed',
    fullSaved.count === 25 && fullSaved.saved && !fullSaved.warning && fullSaved.warningHidden,
    JSON.stringify(fullSaved),
  );

  /* 6c5 - a failed browser write is reported, not described as saved */
  await resetBoard();
  await page.goto(`${url}#pins=5109,4714,murple,24,Keep+me`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await page.evaluate(() => {
    const real = Storage.prototype.setItem;
    window.__restoreSetItem = () => {
      Storage.prototype.setItem = real;
    };
    Storage.prototype.setItem = function patched(key, value) {
      if (key === 'pinboard.collections.v1') throw new DOMException('full', 'QuotaExceededError');
      return real.call(this, key, value);
    };
  });
  await cardAction(page, 'deleteBtn');
  await cardAction(page, 'deleteBtn');
  await idle();
  const failedWrite = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    return {
      stored: store.items[0].pins.map((pin) => pin.caption),
      warning: document.getElementById('savedBtn').classList.contains('has-warning'),
      toast: document.getElementById('toastText').textContent,
    };
  });
  check(
    'a failed save leaves the stored collection untouched',
    JSON.stringify(failedWrite.stored) === JSON.stringify(['Keep me']),
    JSON.stringify(failedWrite.stored),
  );
  check(
    'a failed save marks Saved and says not saved in the toast',
    failedWrite.warning && /not saved/i.test(failedWrite.toast),
    JSON.stringify(failedWrite),
  );

  await page.click('#savedBtn');
  await page.waitForSelector('#collections[open]');
  await idle();
  const failedSheet = await page.evaluate(() => ({
    shown: !document.getElementById('collectionsWarning').hidden,
    text: document.getElementById('collectionsWarning').textContent,
  }));
  check(
    'the sheet says changes are not being saved and suggests an export',
    failedSheet.shown && /being saved/.test(failedSheet.text) && /Export/.test(failedSheet.text),
    failedSheet.text,
  );
  await page.keyboard.press('Escape');
  await idle();
  await page.evaluate(() => window.__restoreSetItem());
  await page.click('#undoBtn');
  await idle();
  const recovered = await page.evaluate(() => ({
    warning: document.getElementById('savedBtn').classList.contains('has-warning'),
    warningHidden: document.getElementById('collectionsWarning').hidden,
    pins: document.querySelectorAll('.pin').length,
  }));
  check(
    'a later successful save clears the warning',
    !recovered.warning && recovered.warningHidden && recovered.pins === 1,
    JSON.stringify(recovered),
  );

  /* 6c6 - two tabs share the store without editing each other's collection */
  await resetBoard();
  await page.evaluate(() => {
    localStorage.setItem(
      'pinboard.collections.v1',
      JSON.stringify({
        current: 'alpha',
        items: [
          {
            id: 'alpha',
            name: 'Alpha',
            savedAt: 1,
            pins: [{ x: 0.3, y: 0.3, colour: 'blue', number: '1', caption: 'Alpha pin' }],
          },
          {
            id: 'beta',
            name: 'Beta',
            savedAt: 1,
            pins: [{ x: 0.5, y: 0.5, colour: 'green', number: '2', caption: 'Beta pin' }],
          },
        ],
      }),
    );
  });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  const other = await browser.newPage();
  await other.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  await other.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  other.on('pageerror', (e) => errors.push(`other: ${e}`));
  other.on('console', (m) => {
    if (m.type() === 'error') errors.push(`other: ${m.text()}`);
  });
  await other.goto(url, { waitUntil: 'load' });
  await other.waitForSelector('.pin');

  /* The other tab opens Beta, changing the shared current pointer. */
  await other.click('#savedBtn');
  await other.waitForSelector('#collections[open]');
  await idleOn(other);
  await other.evaluate(() => {
    const row = [...document.querySelectorAll('.collec')].find(
      (item) => item.querySelector('.collec__name').textContent === 'Beta',
    );
    row.querySelector('.collec__body').click();
  });
  await idleOn(other);
  const otherBeta = await other.evaluate(() => ({
    title: document.getElementById('spotTitle').textContent,
    caption: document.getElementById('spotCaption').textContent,
  }));
  check('the other tab opens Beta', otherBeta.caption === 'Beta pin', JSON.stringify(otherBeta));

  /* This tab still edits Alpha, not Beta just because Beta became current.
   Puppeteer will only click inside the foreground tab. */
  await page.bringToFront();
  await cardAction(page, 'deleteBtn');
  await cardAction(page, 'deleteBtn');
  await idle();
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
  check(
    'a save follows this tab’s collection, not the pointer another tab moved',
    isolated.alphaPins === 0 &&
      JSON.stringify(isolated.betaPins) === JSON.stringify(['Beta pin']) &&
      isolated.current === 'beta' &&
      isolated.pagePins === 0,
    JSON.stringify(isolated),
  );

  /* Both tabs open the same collection; an edit in one refreshes the other. */
  await resetBoard();
  await page.evaluate(() => {
    localStorage.setItem(
      'pinboard.collections.v1',
      JSON.stringify({
        current: 'shared-tab',
        items: [
          {
            id: 'shared-tab',
            name: 'Shared tab',
            savedAt: 1,
            pins: [{ x: 0.5, y: 0.5, colour: 'purple', number: '4', caption: 'Before' }],
          },
        ],
      }),
    );
  });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await other.goto(url, { waitUntil: 'load' });
  await other.waitForSelector('.pin');
  await other.bringToFront();
  await cardAction(other, 'editBtn');
  await other.waitForSelector('#composer[open]');
  await idleOn(other);
  await other.click('#caption', { clickCount: 3 });
  await other.type('#caption', 'From other tab');
  await other.click('#savePin');
  await idleOn(other);
  await page.waitForFunction(() => document.getElementById('spotCaption').textContent === 'From other tab', {
    timeout: 4000,
  });
  const refreshed = await page.evaluate(() => ({
    caption: document.getElementById('spotCaption').textContent,
    pins: document.querySelectorAll('.pin').length,
    undoDisabled: document.getElementById('undoBtn').disabled,
    toast: document.getElementById('toastText').textContent,
    hash: location.hash,
  }));
  check(
    'an edit in the other tab refreshes this board and its link',
    refreshed.caption === 'From other tab' && refreshed.pins === 1 && /purple,4,From\+other\+tab/.test(refreshed.hash),
    JSON.stringify(refreshed),
  );
  check(
    'the refreshed board starts a fresh history and says where it came from',
    refreshed.undoDisabled && /another tab/.test(refreshed.toast),
    JSON.stringify(refreshed),
  );

  /* Deleting the collection in the other tab keeps this board on screen and
   detaches it, so the next edit saves it as a new collection. */
  await other.click('#savedBtn');
  await other.waitForSelector('#collections[open]');
  await idleOn(other);
  await rowAction(other, '.collec.is-current', 'collec__delete');
  await idleOn(other);
  await rowAction(other, '.collec.is-current', 'collec__delete');
  await idleOn(other);
  await page.waitForFunction(() => document.getElementById('savedBtn').classList.contains('has-warning'), {
    timeout: 4000,
  });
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
  check(
    'deleting the collection in one tab leaves the board visible in the other',
    detached.items === 0 && detached.pins === 1 && detached.caption === 'From other tab',
    JSON.stringify(detached),
  );
  check(
    'the detached board says the collection went and warns it is not saved',
    /deleted in another tab/.test(detached.warning) && /another tab/.test(detached.toast),
    JSON.stringify(detached),
  );

  await page.bringToFront();
  await page.click('#addBtn');
  await idle();
  const newSpot = await page.evaluate(() => {
    const r = document.getElementById('viewport').getBoundingClientRect();
    return { x: r.left + r.width * 0.68, y: r.top + r.height * 0.32 };
  });
  await page.mouse.click(newSpot.x, newSpot.y);
  await page.waitForSelector('#composer[open]');
  await page.click('#savePin');
  await idle();
  const resaved = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    const entry = store.items[0];
    return {
      items: store.items.length,
      pins: entry ? entry.pins.length : 0,
      warning: document.getElementById('savedBtn').classList.contains('has-warning'),
    };
  });
  check(
    'the detached board saves as a new collection on its next edit',
    resaved.items === 1 && resaved.pins === 2 && !resaved.warning,
    JSON.stringify(resaved),
  );

  /* A composer open in this tab must not overwrite an edit made in the other tab. */
  const seedTwoTabs = async (caption) => {
    await resetBoard();
    await page.evaluate((text) => {
      localStorage.setItem(
        'pinboard.collections.v1',
        JSON.stringify({
          current: 'room',
          items: [
            {
              id: 'room',
              name: 'Room',
              savedAt: 1,
              pins: [{ x: 0.5, y: 0.5, colour: 'purple', number: '4', caption: text }],
            },
          ],
        }),
      );
    }, caption);
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForSelector('.pin');
    await other.goto(url, { waitUntil: 'load' });
    await other.waitForSelector('.pin');
  };
  const editPinOn = async (target, caption) => {
    await target.bringToFront();
    await cardAction(target, 'editBtn');
    await target.waitForSelector('#composer[open]');
    await idleOn(target);
    await target.click('#caption', { clickCount: 3 });
    await target.type('#caption', caption);
    await target.click('#savePin');
    await idleOn(target);
  };

  await seedTwoTabs('Base');
  await page.bringToFront();
  await cardAction(page, 'editBtn');
  await page.waitForSelector('#composer[open]');
  await idle();
  await page.click('#caption', { clickCount: 3 });
  await page.type('#caption', 'My change');

  await editPinOn(other, 'Other tab wins');
  const pendingToast = await page.evaluate(() => document.getElementById('toastText').textContent);
  check(
    'a change in the other tab is noticed while the composer is open',
    /another tab/i.test(pendingToast),
    pendingToast,
  );

  await page.bringToFront();
  await page.click('#savePin');
  await idle();
  await page.waitForFunction(() => /another tab/i.test(document.getElementById('toastText').textContent), {
    timeout: 4000,
  });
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
  check(
    'saving a composer after the other tab changed the collection keeps both versions',
    conflictSave.names.includes('Room') &&
      conflictSave.names.includes('Room copy') &&
      conflictSave.captions.includes('Other tab wins') &&
      conflictSave.captions.includes('My change') &&
      conflictSave.card === 'My change' &&
      !conflictSave.warning,
    JSON.stringify(conflictSave),
  );
  check(
    'the toast explains that the edit went into a copy',
    /Room copy/.test(conflictSave.toast) && /another tab/.test(conflictSave.toast),
    conflictSave.toast,
  );

  /* If that save also fails, the local edit stays on screen with Undo; the other
   tab's stored version is not allowed to replace it when the composer closes. */
  await seedTwoTabs('Base');
  await page.bringToFront();
  await cardAction(page, 'editBtn');
  await page.waitForSelector('#composer[open]');
  await idle();
  await page.click('#caption', { clickCount: 3 });
  await page.type('#caption', 'My unsaved change');
  await editPinOn(other, 'Other tab wins');
  await page.bringToFront();
  await page.evaluate(() => {
    const real = Storage.prototype.setItem;
    window.__restoreSetItem = () => {
      Storage.prototype.setItem = real;
    };
    Storage.prototype.setItem = function patched(key, value) {
      if (key === 'pinboard.collections.v1') throw new DOMException('full', 'QuotaExceededError');
      return real.call(this, key, value);
    };
  });
  await page.click('#savePin');
  await idle();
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
  check(
    'a failed save after a remote change keeps the local edit and its undo',
    failedConflict.card === 'My unsaved change' &&
      failedConflict.pins === 1 &&
      failedConflict.warning &&
      !failedConflict.undoDisabled,
    JSON.stringify(failedConflict),
  );
  check(
    'the failed conflict save leaves the other tab’s stored version intact',
    failedConflict.items === 1 &&
      JSON.stringify(failedConflict.stored) === JSON.stringify(['Other tab wins']) &&
      /not saved/i.test(failedConflict.toast),
    JSON.stringify(failedConflict),
  );
  await page.evaluate(() => window.__restoreSetItem());

  /* Undoing a deletion in the other tab reattaches this untouched board. */
  await seedTwoTabs('Stay');
  await other.bringToFront();
  await other.click('#savedBtn');
  await other.waitForSelector('#collections[open]');
  await idleOn(other);
  await rowAction(other, '.collec.is-current', 'collec__delete');
  await idleOn(other);
  await rowAction(other, '.collec.is-current', 'collec__delete');
  await idleOn(other);
  await page.waitForFunction(() => document.getElementById('savedBtn').classList.contains('has-warning'), {
    timeout: 4000,
  });
  await other.click('#collectionsUndo');
  await idleOn(other);
  await page.waitForFunction(() => !document.getElementById('savedBtn').classList.contains('has-warning'), {
    timeout: 4000,
  });
  const reattached = await page.evaluate(() => ({
    pins: document.querySelectorAll('.pin').length,
    card: document.getElementById('spotCaption').textContent,
    toast: document.getElementById('toastText').textContent,
  }));
  check(
    'undoing the other tab’s deletion reconnects the detached board',
    reattached.pins === 1 && reattached.card === 'Stay' && /Reconnected/.test(reattached.toast),
    JSON.stringify(reattached),
  );
  await page.bringToFront();
  await cardAction(page, 'deleteBtn');
  await cardAction(page, 'deleteBtn');
  await idle();
  const rejoined = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    return {
      items: store.items.length,
      id: store.items[0]?.id,
      pins: store.items[0]?.pins.length,
    };
  });
  check(
    'the reconnected board edits the restored collection, not a duplicate',
    rejoined.items === 1 && rejoined.id === 'room' && rejoined.pins === 0,
    JSON.stringify(rejoined),
  );

  await other.close();
  await resetBoard();

  /* 6d - a new pin continues the last numbered circuit */
  const addPinAt = async (fx, fy) => {
    await page.click('#addBtn');
    await idle();
    const at = await page.evaluate(
      (rx, ry) => {
        const r = document.getElementById('viewport').getBoundingClientRect();
        return { x: r.left + r.width * rx, y: r.top + r.height * ry };
      },
      fx,
      fy,
    );
    await page.mouse.click(at.x, at.y);
    await page.waitForSelector('#composer[open]');
  };
  const draftValues = () =>
    page.evaluate(() => ({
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
  await idle();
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
  check(
    'no number on the last pin means no inheritance',
    noInherit.colour === '' && noInherit.number === '',
    JSON.stringify(noInherit),
  );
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

  const longPins = Array.from(
    { length: 40 },
    (_, i) => `${1000 + i * 40},${1000 + i * 40},blue,${i},${'x'.repeat(100)}`,
  ).join(';');
  await page.goto(`${url}#pins=${longPins}`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  /* A saved collection's Share copies when there is no share sheet, and long
   links still get the warning. */
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
  });
  await page.click('#savedBtn');
  await page.waitForSelector('#collections[open]');
  await idle();
  await rowAction(page, '.collec.is-current', 'collec__share');
  await page.waitForFunction(() => /long/i.test(document.getElementById('collectionsStatusText').textContent), {
    timeout: 5000,
  });
  const longStatus = await page.evaluate(() => document.getElementById('collectionsStatusText').textContent);
  check('long links warn when copied from a saved collection', /long/i.test(longStatus), longStatus);
  await page.keyboard.press('Escape');
  await idle();
}
