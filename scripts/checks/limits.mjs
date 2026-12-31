/**
 * Sections 6c4-6c5, 6d-6e: collection-list limits, failed writes, numbering
 * inheritance and the 40-pin cap.
 *
 * Each suite sets up its own page through h.begin, so it can run alone or in
 * any order.
 */
export async function run(h) {
  const { page, url, resetBoard, cardAction, rowAction, begin, idle, check } = h;

  await begin({ snap: false });

  /* 6c4 - a full collection list refuses new work, never evicts, and says so */
  await resetBoard();
  const fullIds = await page.evaluate(() => {
    const items = Array.from({ length: 100 }, (_, i) => ({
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
    fullNew.ids.length === 100 && JSON.stringify(fullNew.ids) === JSON.stringify(fullIds) && fullNew.rows === 100,
    JSON.stringify(fullNew.ids),
  );
  check(
    'the refusal says why and leaves the current collection alone',
    /100 collections/.test(fullNew.status) && fullNew.current === 'full0',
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
    warning: document.getElementById('collectionsWarningText').textContent,
    exportShown: !document.getElementById('warningExportBtn').hidden,
    deleteShown: !document.getElementById('warningDeleteBtn').hidden,
    savedHidden: document.getElementById('collectionsSaved').hidden,
  }));
  check(
    'the sheet explains why the board is not in Saved and offers Export everything and Delete a collection',
    fullSheet.warningShown &&
      /100-collection list is full/.test(fullSheet.warning) &&
      fullSheet.exportShown &&
      fullSheet.deleteShown &&
      fullSheet.savedHidden,
    JSON.stringify(fullSheet),
  );
  await page.click('#warningDeleteBtn');
  await idle();
  const deletePrompt = await page.evaluate(() => {
    const active = document.activeElement;
    return {
      focused: Boolean(
        active && (active.classList.contains('collec__delete') || active.classList.contains('collec__more')),
      ),
      status: document.getElementById('collectionsStatusText').textContent,
      rows: document.querySelectorAll('.collec').length,
    };
  });
  check(
    'Delete a collection points at the list without deleting anything',
    deletePrompt.focused && /delete/i.test(deletePrompt.status) && deletePrompt.rows === 100,
    JSON.stringify(deletePrompt),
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
    fullSaved.count === 100 && fullSaved.saved && !fullSaved.warning && fullSaved.warningHidden,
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
    text: document.getElementById('collectionsWarningText').textContent,
    exportShown: !document.getElementById('warningExportBtn').hidden,
    deleteShown: !document.getElementById('warningDeleteBtn').hidden,
    savedHidden: document.getElementById('collectionsSaved').hidden,
  }));
  check(
    'the sheet says changes are not being saved and offers Export everything',
    failedSheet.shown &&
      /being saved/.test(failedSheet.text) &&
      /Export/.test(failedSheet.text) &&
      failedSheet.exportShown &&
      !failedSheet.deleteShown &&
      failedSheet.savedHidden,
    JSON.stringify(failedSheet),
  );
  await page.click('#warningExportBtn');
  await idle();
  const warningExported = await page.evaluate(() => document.getElementById('collectionsStatusText').textContent);
  check('the warning export button exports everything', /Exported everything/.test(warningExported), warningExported);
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
      detected: document.getElementById('numberChip').classList.contains('is-detected'),
    }));

  await page.goto(`${url}#pins=5109,4714,murple,24,First`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await addPinAt(0.6, 0.35);
  const inherited = await draftValues();
  check('new pin inherits the last colour', inherited.colour === 'murple', inherited.colour);
  check('new pin counts the number up', inherited.number === '25', inherited.number);
  check('inherited values are not flagged as detected', !inherited.detected);
  await page.click('#savePin');
  await idle();
  const chained = await page.evaluate(() => location.hash);
  check('the chain writes both pins', /^#u=[^&]*,o,First;[^&]*,p(?:&|$)/.test(chained), chained);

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
  const unnumbered = await draftValues();
  check(
    'a circuit with unnumbered pins keeps the colour but leaves the number blank',
    unnumbered.colour === 'murple' && unnumbered.number === '',
    JSON.stringify(unnumbered),
  );
  await page.evaluate(() => document.getElementById('composer').close());

  await page.goto(`${url}#pins=5109,4714,wasp,07,First;3100,6200,wasp,,Blank`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await addPinAt(0.6, 0.35);
  const respectedBlank = await draftValues();
  check(
    'leaving a pin unnumbered in a numbered circuit keeps the next pin blank too',
    respectedBlank.colour === 'wasp' && respectedBlank.number === '',
    JSON.stringify(respectedBlank),
  );
  await page.evaluate(() => document.getElementById('composer').close());

  await page.goto(`${url}#pins=5109,4714,,3,Off-piste+three`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await addPinAt(0.6, 0.35);
  const offPiste = await draftValues();
  check(
    'numbered off-piste pins keep counting in sequence',
    offPiste.colour === '' && offPiste.number === '4',
    JSON.stringify(offPiste),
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
  await page.waitForSelector('#shareCard[open]');
  await idle();
  await page.click('#shareCard [data-share-tab="link"]');
  await idle();
  const liveLong = await page.evaluate(() => ({
    text: document.getElementById('shareFileSize').textContent,
    warning: document.getElementById('shareFileSize').classList.contains('is-warning'),
  }));
  check(
    'the Link preview warns before sharing when the link is long',
    /^Long link: \d+ characters — some apps may truncate it$/.test(liveLong.text) && liveLong.warning,
    JSON.stringify(liveLong),
  );
  await page.click('#shareGoBtn');
  await page.waitForFunction(
    () =>
      /long/i.test(document.getElementById('toastText').textContent) &&
      document.getElementById('toast').classList.contains('is-on'),
    { timeout: 5000 },
  );
  const longStatus = await page.evaluate(() => document.getElementById('toastText').textContent);
  check('long links warn in a toast when copied from a saved collection', /long/i.test(longStatus), longStatus);
  await page.keyboard.press('Escape');
  await idle();
}
