/**
 * Section 6c6: cross-tab sync and remote conflict handling between two tabs.
 *
 * Each suite sets up its own page through h.begin, so it can run alone or in
 * any order.
 */
export async function run(h) {
  const {
    page,
    browser,
    url,
    resetBoard,
    cardAction,
    rowAction,
    begin,
    idle,
    idleOn,
    check,
    errors,
    failStorageWrites,
  } = h;

  await begin({ snap: false });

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
  await other.click('#caption', { count: 3 });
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
    refreshed.caption === 'From other tab' &&
      refreshed.pins === 1 &&
      /^#p=3uw,3uw,4,From\+other\+tab(?:&|$)/.test(refreshed.hash),
    JSON.stringify(refreshed),
  );
  check(
    'the refreshed board starts a fresh history and says where it came from',
    refreshed.undoDisabled && /another tab/.test(refreshed.toast),
    JSON.stringify(refreshed),
  );

  /* A local-only done tick still reaches the other tab, while the link on both
     sticks to the shared pin fields. */
  await other.bringToFront();
  await other.click('#pinDoneBtn');
  await page.waitForFunction(() => document.getElementById('pinDoneBtn').getAttribute('aria-pressed') === 'true', {
    timeout: 4000,
  });
  const tickSynced = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    const entry = store.items.find((item) => item.id === store.current);
    return {
      pressed: document.getElementById('pinDoneBtn').getAttribute('aria-pressed'),
      stored: entry?.pins[0]?.done === true,
      caption: document.getElementById('spotCaption').textContent,
      toast: document.getElementById('toastText').textContent,
      hash: location.hash,
    };
  });
  check(
    'a done tick in the other tab refreshes this board without touching its link',
    tickSynced.pressed === 'true' &&
      tickSynced.stored &&
      tickSynced.caption === 'From other tab' &&
      /another tab/.test(tickSynced.toast) &&
      /^#p=3uw,3uw,4,From\+other\+tab(?:&|$)/.test(tickSynced.hash),
    JSON.stringify(tickSynced),
  );

  /* A local-only personal note also reaches the other tab without changing
     the shared link. */
  await other.bringToFront();
  await other.click('#personalNoteToggle');
  await other.type('#personalNoteInput', 'From the other tab');
  await other.evaluate(() => document.getElementById('personalNoteInput').blur());
  await page.waitForFunction(() => document.getElementById('personalNoteText').textContent === 'From the other tab', {
    timeout: 4000,
  });
  const noteSynced = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    const entry = store.items.find((item) => item.id === store.current);
    return {
      text: document.getElementById('personalNoteText').textContent,
      stored: entry?.pins[0]?.personalNote,
      caption: document.getElementById('spotCaption').textContent,
      toast: document.getElementById('toastText').textContent,
      hash: location.hash,
    };
  });
  check(
    'a personal note in the other tab refreshes this board without touching its link',
    noteSynced.text === 'From the other tab' &&
      noteSynced.stored === 'From the other tab' &&
      noteSynced.caption === 'From other tab' &&
      /another tab/.test(noteSynced.toast) &&
      /^#p=3uw,3uw,4,From\+other\+tab(?:&|$)/.test(noteSynced.hash),
    JSON.stringify(noteSynced),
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
    await target.click('#caption', { count: 3 });
    await target.type('#caption', caption);
    await target.click('#savePin');
    await idleOn(target);
  };

  await seedTwoTabs('Base');
  await page.bringToFront();
  await cardAction(page, 'editBtn');
  await page.waitForSelector('#composer[open]');
  await idle();
  await page.click('#caption', { count: 3 });
  await page.type('#caption', 'My change');

  await editPinOn(other, 'Other tab wins');
  await page.waitForFunction(
    () => {
      const toast = document.getElementById('toast');
      return toast.classList.contains('is-on') && Number(getComputedStyle(toast).opacity) > 0.99;
    },
    { timeout: 4000 },
  );
  const pendingToast = await page.evaluate(() => {
    const toast = document.getElementById('toast');
    const rect = toast.getBoundingClientRect();
    return {
      text: document.getElementById('toastText').textContent,
      inDialog: toast.closest('#composer') === document.getElementById('composer'),
      inTopLayer: document.getElementById('composer').contains(toast),
      top: Math.round(rect.top),
      bottom: Math.round(rect.bottom),
      vh: window.innerHeight,
      insideViewport: rect.top >= 0 && rect.bottom <= window.innerHeight,
    };
  });
  check(
    'a change in the other tab is noticed while the composer is open',
    /another tab/i.test(pendingToast.text) && pendingToast.insideViewport,
    JSON.stringify(pendingToast),
  );
  check(
    'the toast mounts inside the open dialog so its top layer cannot hide it',
    pendingToast.inDialog && pendingToast.inTopLayer,
    JSON.stringify(pendingToast),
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
      toastInBody: document.getElementById('toastStack').parentElement === document.body,
      warning: document.getElementById('savedBtn').classList.contains('has-warning'),
    };
  });
  check(
    'the toast returns to the page once the composer closes',
    conflictSave.toastInBody,
    JSON.stringify(conflictSave),
  );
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
  await page.click('#caption', { count: 3 });
  await page.type('#caption', 'My unsaved change');
  await editPinOn(other, 'Other tab wins');
  await page.bringToFront();
  await failStorageWrites();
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
}
