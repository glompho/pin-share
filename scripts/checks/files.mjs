/**
 * Sections 6c3-6c3b: exporting and importing collection files, legacy shapes
 * and import conflicts.
 *
 * Each suite sets up its own page through h.begin, so it can run alone or in
 * any order.
 */
export async function run(h) {
  const { page, url, resetBoard, begin, idle, check, errors, rowAction } = h;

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

  /* 6c3a — a saved collection's Share button opens a card that shares its
     link, or PNG/SVG with notes (poster) or without notes (map and pins only). */
  await page.evaluate(() => document.getElementById('collections').close());
  await resetBoard();
  const posterBoard = ['5109,4714,murple,24,Nice+crimp', '3100,6200,green,7,Second+note+for+the+poster'].join(';');
  await page.goto(`${url}#pins=${posterBoard}`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  await page.click('#savedBtn');
  await page.waitForSelector('#collections[open]');
  await idle();
  await page.evaluate(() => {
    window.__downloads = [];
    window.__exportBlobs = [];
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
  });
  await rowAction(page, '.collec.is-current', 'collec__share');
  await page.waitForSelector('#shareCard[open]');
  await idle();
  const posterAction = async (format, notes, status) => {
    await page.evaluate(() => {
      window.__downloads = [];
      window.__exportBlobs = [];
      document.getElementById('shareCardStatus').textContent = '';
    });
    await page.click(`#shareCard [data-share-tab="${format}"]`);
    await idle();
    await page.click(`#shareCard [data-share-notes="${notes}"]`);
    await idle();
    await page.click('#shareGoBtn');
    await page.waitForFunction(
      (expected) => document.getElementById('shareCardStatus').textContent === expected,
      { timeout: 10000 },
      status,
    );
    await idle();
  };

  await page.click('#shareCard [data-share-tab="link"]');
  await idle();
  await page.evaluate(() => {
    window.__downloads = [];
    window.__exportBlobs = [];
  });
  const qrButton = await page.evaluate(() => {
    const qr = document.getElementById('shareLinkQr');
    return {
      tag: qr.tagName,
      hidden: qr.hidden,
      label: qr.getAttribute('aria-label') || '',
    };
  });
  await page.click('#shareLinkQr');
  await page.waitForFunction(() => document.getElementById('shareCardStatus').textContent === 'Saved QR code.', {
    timeout: 4000,
  });
  const qrDownload = await page.evaluate(async () => {
    const blob = [...window.__exportBlobs].reverse().find((candidate) => candidate.type.includes('svg'));
    return {
      filename: window.__downloads[window.__downloads.length - 1] || '',
      type: blob ? blob.type : '',
      text: blob ? await blob.text() : '',
    };
  });
  check(
    'the Link preview QR button downloads its own SVG',
    qrButton.tag === 'BUTTON' &&
      !qrButton.hidden &&
      qrButton.label.includes('Download QR code') &&
      qrDownload.filename === 'works-pins-shared-collection-qr.svg' &&
      qrDownload.type.includes('image/svg+xml') &&
      qrDownload.text.includes('<svg') &&
      qrDownload.text.includes('<path') &&
      qrDownload.text.includes('aria-label="QR code for Shared collection with notes"'),
    JSON.stringify({ qrButton, ...qrDownload, text: `${qrDownload.text.length} chars` }),
  );

  await page.evaluate(() => {
    window.__printed = null;
    Object.defineProperty(window, 'print', {
      value: () => {
        window.__printed = {
          title: document.title,
          html: document.getElementById('printSheet').innerHTML,
        };
      },
      configurable: true,
    });
  });
  await page.click('#sharePrintBtn');
  const printPoster = await page.evaluate(() => {
    const sheet = document.getElementById('printSheet');
    return {
      printed: window.__printed,
      hiddenOnScreen: getComputedStyle(sheet).display === 'none',
      titleAfter: document.title,
    };
  });
  check(
    'Print / PDF prepares the current A4 poster and opens the print dialog',
    Boolean(printPoster.printed) &&
      printPoster.printed.title === 'Shared collection — Works Pins' &&
      printPoster.titleAfter === 'Shared collection · 2 pins — Works Pins' &&
      printPoster.hiddenOnScreen &&
      printPoster.printed.html.includes('PINNED PROBLEMS') &&
      printPoster.printed.html.includes('SCAN TO OPEN') &&
      printPoster.printed.html.includes('Green 7') &&
      printPoster.printed.html.includes('Second note for the poster'),
    JSON.stringify({
      title: printPoster.printed?.title,
      titleAfter: printPoster.titleAfter,
      hiddenOnScreen: printPoster.hiddenOnScreen,
      length: printPoster.printed?.html.length || 0,
    }),
  );
  await page.emulateMediaType('print');
  const printMedia = await page.evaluate(() => ({
    sheet: getComputedStyle(document.getElementById('printSheet')).display,
    map: getComputedStyle(document.querySelector('.map-area')).display,
    dialog: getComputedStyle(document.getElementById('shareCard')).display,
  }));
  await page.emulateMediaType('screen');
  check(
    'print media shows only the poster sheet, not the app chrome',
    printMedia.sheet === 'flex' && printMedia.map === 'none' && printMedia.dialog === 'none',
    JSON.stringify(printMedia),
  );

  await posterAction('svg', true, 'Saved SVG.');
  const posterSvg = await page.evaluate(async () => {
    const blob = [...window.__exportBlobs].reverse().find((candidate) => candidate.type.includes('svg'));
    const text = blob ? await blob.text() : '';
    return {
      filename: window.__downloads[window.__downloads.length - 1] || '',
      type: blob ? blob.type : '',
      text,
      cardOpen: document.getElementById('shareCard').open,
      status: document.getElementById('shareCardStatus').textContent,
      disabled: document.getElementById('shareGoBtn').disabled,
    };
  });
  check(
    'Share as SVG with notes downloads a white poster with the plan, pins and note list',
    posterSvg.filename === 'works-pins-shared-collection.svg' &&
      posterSvg.type.includes('image/svg+xml') &&
      posterSvg.cardOpen &&
      posterSvg.status === 'Saved SVG.' &&
      !posterSvg.disabled &&
      /<svg[^>]+width="1400"/.test(posterSvg.text) &&
      /<rect width="1400" height="\d+" fill="#ffffff"\/>/.test(posterSvg.text) &&
      /<text[^>]*>Shared collection<\/text>/.test(posterSvg.text) &&
      posterSvg.text.includes('2 pins · Made ') &&
      posterSvg.text.includes('Murple 24') &&
      posterSvg.text.includes('Nice crimp') &&
      posterSvg.text.includes('Green 7') &&
      posterSvg.text.includes('Second note for the poster') &&
      posterSvg.text.includes('PINNED PROBLEMS') &&
      posterSvg.text.includes('SCAN TO OPEN'),
    JSON.stringify({
      filename: posterSvg.filename,
      type: posterSvg.type,
      cardOpen: posterSvg.cardOpen,
      status: posterSvg.status,
      length: posterSvg.text.length,
    }),
  );

  await posterAction('svg', false, 'Saved SVG.');
  const posterMapSvg = await page.evaluate(async () => {
    const blob = [...window.__exportBlobs].reverse().find((candidate) => candidate.type.includes('svg'));
    const text = blob ? await blob.text() : '';
    const root = /^<svg[^>]*width="(\d+)" height="(\d+)"/.exec(text);
    return {
      filename: window.__downloads[window.__downloads.length - 1] || '',
      type: blob ? blob.type : '',
      width: root ? Number(root[1]) : 0,
      height: root ? Number(root[2]) : 0,
      text,
    };
  });
  check(
    'Share as SVG without notes is only the map and pins, with no header, footer or sidebar',
    posterMapSvg.filename === 'works-pins-shared-collection-map.svg' &&
      posterMapSvg.type.includes('image/svg+xml') &&
      posterMapSvg.width > 900 &&
      posterMapSvg.width < 1000 &&
      posterMapSvg.height > posterMapSvg.width &&
      posterMapSvg.text.includes('<path') &&
      posterMapSvg.text.includes('>24</text>') &&
      posterMapSvg.text.includes('>7</text>') &&
      posterMapSvg.text.includes('stroke="#141517"') &&
      !posterMapSvg.text.includes('PINNED PROBLEMS') &&
      !posterMapSvg.text.includes('WORKS PINS') &&
      !posterMapSvg.text.includes('THE CLIMBING WORKS') &&
      !posterMapSvg.text.includes('Shared collection') &&
      !posterMapSvg.text.includes('Nice crimp') &&
      !posterMapSvg.text.includes('Second note for the poster') &&
      !posterMapSvg.text.includes('Made ') &&
      !posterMapSvg.text.includes('SCAN TO OPEN'),
    JSON.stringify({
      filename: posterMapSvg.filename,
      type: posterMapSvg.type,
      width: posterMapSvg.width,
      height: posterMapSvg.height,
      length: posterMapSvg.text.length,
    }),
  );

  const readPng = () =>
    page.evaluate(async () => {
      const blob = [...window.__exportBlobs].reverse().find((candidate) => candidate.type === 'image/png');
      if (!blob) return { filename: '', type: '', size: 0, width: 0, height: 0, corner: [], ink: 0 };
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

  await posterAction('png', true, 'Saved PNG.');
  const posterPng = await readPng();
  check(
    'Share as PNG with notes downloads a crisp white poster with the plan drawn on it',
    posterPng.filename === 'works-pins-shared-collection.png' &&
      posterPng.type === 'image/png' &&
      posterPng.size > 10_000 &&
      posterPng.width === 2800 &&
      posterPng.height >= 2500 &&
      posterPng.corner.join(',') === '255,255,255,255' &&
      posterPng.ink > 100,
    JSON.stringify(posterPng),
  );

  await posterAction('png', false, 'Saved PNG.');
  const posterMapPng = await readPng();
  check(
    'Share as PNG without notes downloads a crisp map-only PNG',
    posterMapPng.filename === 'works-pins-shared-collection-map.png' &&
      posterMapPng.type === 'image/png' &&
      posterMapPng.size > 10_000 &&
      posterMapPng.width === posterMapSvg.width * 2 &&
      posterMapPng.height === posterMapSvg.height * 2 &&
      posterMapPng.corner.join(',') === '255,255,255,255' &&
      posterMapPng.ink > 100,
    JSON.stringify(posterMapPng),
  );

  await page.evaluate(() => {
    window.__printed = null;
  });
  await page.click('#sharePrintBtn');
  const printMapOnly = await page.evaluate(() => window.__printed?.html || '');
  check(
    'Print / PDF follows the current notes choice and leaves out a map-only footer',
    printMapOnly.includes('<svg') &&
      printMapOnly.includes('<path') &&
      !printMapOnly.includes('PINNED PROBLEMS') &&
      !printMapOnly.includes('SCAN TO OPEN'),
    `${printMapOnly.length} chars`,
  );

  await page.evaluate(() => {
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
  await posterAction('png', true, 'Shared PNG.');
  const posterShared = await page.evaluate(() => ({
    shared: window.__sharedImage,
    downloads: window.__downloads.slice(),
  }));
  check(
    'Share as PNG hands the poster file to the native share sheet when files can be shared',
    posterShared.downloads.length === 0 &&
      posterShared.shared &&
      posterShared.shared.title === 'Works Pins' &&
      posterShared.shared.name === 'works-pins-shared-collection.png' &&
      posterShared.shared.type === 'image/png' &&
      posterShared.shared.size > 10_000 &&
      posterShared.shared.text === '2 pins on The Climbing Works plan',
    JSON.stringify(posterShared),
  );

  await page.evaluate(() => {
    window.__sharedImage = null;
  });
  await posterAction('svg', false, 'Shared SVG.');
  const posterSvgShared = await page.evaluate(() => ({
    shared: window.__sharedImage,
    downloads: window.__downloads.slice(),
  }));
  check(
    'Share as SVG hands the map file to the native share sheet when files can be shared',
    posterSvgShared.downloads.length === 0 &&
      posterSvgShared.shared &&
      posterSvgShared.shared.title === 'Works Pins' &&
      posterSvgShared.shared.name === 'works-pins-shared-collection-map.svg' &&
      posterSvgShared.shared.type === 'image/svg+xml' &&
      posterSvgShared.shared.size > 1000 &&
      posterSvgShared.shared.text === '2 pins on The Climbing Works plan',
    JSON.stringify(posterSvgShared),
  );

  /* Sharing another saved row exports that row's collection, not the board
     currently open. */
  await page.click('#shareCard [data-share-close]');
  await idle();
  await page.click('#duplicateBtn');
  await idle();
  await page.click('#savedBtn');
  await page.waitForSelector('#collections[open]');
  await idle();
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
  });
  await rowAction(page, '.collec:not(.is-current)', 'collec__share');
  await page.waitForSelector('#shareCard[open]');
  await idle();
  const otherCardTitle = await page.evaluate(() => document.getElementById('shareCardTitle').textContent);
  await posterAction('svg', false, 'Saved SVG.');
  const otherPoster = await page.evaluate(async () => {
    const blob = [...window.__exportBlobs].reverse().find((candidate) => candidate.type.includes('svg'));
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    const current = store.items.find((entry) => entry.id === store.current);
    return {
      filename: window.__downloads[window.__downloads.length - 1] || '',
      currentName: current ? current.name : '',
      boardPins: document.querySelectorAll('.pin').length,
      text: blob ? await blob.text() : '',
    };
  });
  check(
    'Share on another saved row exports that collection without switching the board',
    otherCardTitle === 'Shared collection' &&
      otherPoster.filename === 'works-pins-shared-collection-map.svg' &&
      otherPoster.currentName === 'Shared collection copy' &&
      otherPoster.boardPins === 2 &&
      otherPoster.text.includes('>24</text>') &&
      !otherPoster.text.includes('Shared collection copy') &&
      !otherPoster.text.includes('PINNED PROBLEMS'),
    JSON.stringify({ otherCardTitle, ...otherPoster, text: `${otherPoster.text.length} chars` }),
  );

  check('sharing the poster raises no console errors', errors.length === 0, errors.join(' | '));
  await page.click('#shareCard [data-share-close]');
  await idle();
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
      /^#w=5eg,5eg,7,Wasp\+7$/.test(col_importedAll.hash) &&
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
