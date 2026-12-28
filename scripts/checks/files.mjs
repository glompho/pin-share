/**
 * Sections 6c3-6c3b: exporting and importing collection files, legacy shapes
 * and import conflicts.
 *
 * Each suite sets up its own page through h.begin, so it can run alone or in
 * any order.
 */
export async function run(h) {
  const { page, url, resetBoard, begin, idle, check, errors } = h;

  await begin({ snap: false });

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

  /* 6c3a — the current collection exports as a white poster SVG or PNG,
     downloading it or handing a PNG file to the native share sheet. */
  await page.evaluate(() => document.getElementById('collections').close());
  await resetBoard();
  const posterBoard = ['5109,4714,murple,24,Nice+crimp', '3100,6200,green,7,Second+note+for+the+poster'].join(';');
  await page.goto(`${url}#pins=${posterBoard}`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  await page.click('#savedBtn');
  await page.waitForSelector('#collections[open]');
  await idle();
  const posterButtons = await page.evaluate(() => ({
    lead: document.querySelector('#collections .collections__lead').textContent,
    buttons: [...document.querySelectorAll('.collections__image button')].map((button) => button.textContent.trim()),
    dialogs: document.querySelectorAll('dialog[open]').length,
  }));
  check(
    'the Share & save sheet offers Save image and SVG for the current collection',
    posterButtons.buttons.join('|') === 'Save image|SVG' &&
      /image/i.test(posterButtons.lead) &&
      posterButtons.dialogs === 1,
    JSON.stringify(posterButtons),
  );

  await page.evaluate(() => {
    window.__downloads = [];
    window.__exportBlobs = [];
  });
  await page.click('#saveSvgBtn');
  await page.waitForFunction(() => /Saved SVG/.test(document.getElementById('collectionsStatusText').textContent), {
    timeout: 4000,
  });
  const posterSvg = await page.evaluate(async () => {
    const blob = [...window.__exportBlobs].reverse().find((candidate) => candidate.type.includes('svg'));
    const text = blob ? await blob.text() : '';
    return {
      filename: window.__downloads[window.__downloads.length - 1] || '',
      type: blob ? blob.type : '',
      text,
      disabled: document.getElementById('saveSvgBtn').disabled,
    };
  });
  check(
    'Save SVG downloads a white poster with the plan, pins and note list',
    posterSvg.filename === 'works-pins-shared-collection.svg' &&
      posterSvg.type.includes('image/svg+xml') &&
      !posterSvg.disabled &&
      /<svg[^>]+width="1400"/.test(posterSvg.text) &&
      /<rect width="1400" height="\d+" fill="#ffffff"\/>/.test(posterSvg.text) &&
      /<text[^>]*>Shared collection<\/text>/.test(posterSvg.text) &&
      posterSvg.text.includes('2 pins · Made ') &&
      posterSvg.text.includes('Murple 24') &&
      posterSvg.text.includes('Nice crimp') &&
      posterSvg.text.includes('Green 7') &&
      posterSvg.text.includes('Second note for the poster') &&
      posterSvg.text.includes('PINNED PROBLEMS'),
    JSON.stringify({
      filename: posterSvg.filename,
      type: posterSvg.type,
      disabled: posterSvg.disabled,
      length: posterSvg.text.length,
    }),
  );

  await page.evaluate(() => {
    window.__downloads = [];
    window.__exportBlobs = [];
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
  });
  await page.click('#saveImageBtn');
  await page.waitForFunction(() => /Saved image/.test(document.getElementById('collectionsStatusText').textContent), {
    timeout: 10000,
  });
  const posterPng = await page.evaluate(async () => {
    const blob = [...window.__exportBlobs].reverse().find((candidate) => candidate.type === 'image/png');
    if (!blob) return { filename: '', size: 0, width: 0, height: 0, corner: [], ink: 0 };
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = 280;
    canvas.height = Math.round((bitmap.height / bitmap.width) * 280);
    const context = canvas.getContext('2d');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let ink = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] < 180 && data[i + 1] < 180 && data[i + 2] < 180) ink += 1;
    }
    const corner = [...context.getImageData(1, 1, 1, 1).data];
    return {
      filename: window.__downloads[window.__downloads.length - 1] || '',
      type: blob.type,
      size: blob.size,
      width: bitmap.width,
      height: bitmap.height,
      corner,
      ink,
    };
  });
  check(
    'Save image downloads a crisp white PNG with the plan drawn on it',
    posterPng.filename === 'works-pins-shared-collection.png' &&
      posterPng.type === 'image/png' &&
      posterPng.size > 10_000 &&
      posterPng.width === 2800 &&
      posterPng.height >= 2500 &&
      posterPng.corner.join(',') === '255,255,255,255' &&
      posterPng.ink > 100,
    JSON.stringify(posterPng),
  );

  await page.evaluate(() => {
    window.__downloads = [];
    window.__exportBlobs = [];
    window.__sharedImage = null;
    Object.defineProperty(navigator, 'canShare', {
      value: (data) => Boolean(data && Array.isArray(data.files) && data.files.length === 1),
      configurable: true,
    });
    Object.defineProperty(navigator, 'share', {
      value: async (data) => {
        const file = data.files[0];
        window.__sharedImage = {
          title: data.title,
          text: data.text,
          name: file.name,
          type: file.type,
          size: file.size,
        };
      },
      configurable: true,
    });
  });
  await page.click('#saveImageBtn');
  await page.waitForFunction(() => /Shared image/.test(document.getElementById('collectionsStatusText').textContent), {
    timeout: 10000,
  });
  const posterShared = await page.evaluate(() => ({
    shared: window.__sharedImage,
    downloads: window.__downloads.slice(),
  }));
  check(
    'Save image hands the PNG to the native share sheet when files can be shared',
    posterShared.downloads.length === 0 &&
      posterShared.shared &&
      posterShared.shared.title === 'Works Pins' &&
      posterShared.shared.name === 'works-pins-shared-collection.png' &&
      posterShared.shared.type === 'image/png' &&
      posterShared.shared.size > 10_000 &&
      posterShared.shared.text === '2 pins on The Climbing Works plan',
    JSON.stringify(posterShared),
  );
  check('exporting the poster raises no console errors', errors.length === 0, errors.join(' | '));
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
    document.getElementById('collections').close();
  });
  await idle();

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
}
