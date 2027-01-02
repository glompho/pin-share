/**
 * Sections 3-5c: empty landing, collapsed card, the note-first composer, editing and the keyboard path.
 *
 * Each suite sets up its own page through h.begin, so it can run alone or in
 * any order.
 */
export async function run(h) {
  const { page, url, resetBoard, cardAction, begin, idle, check, stubClipboard } = h;

  await begin({ snap: false });

  /* 3 — empty landing, on a first visit with nothing saved */
  await page.goto(url, { waitUntil: 'load' });
  const landing = await page.evaluate(() => ({
    prompt: !document.getElementById('dropBtn').hidden,
    note: !document.getElementById('boardNote').hidden,
    duplicateHint: Boolean(document.querySelector('.plan-hint')),
    card: document.getElementById('card').hidden,
    pin: document.querySelectorAll('.pin').length,
    title: document.title,
  }));
  check('no hash → prompt shown', landing.prompt && landing.card);
  check(
    'no hash → one empty-state note, no second prompt',
    landing.note && !landing.duplicateHint,
    JSON.stringify(landing),
  );
  check('no hash → no pin', landing.pin === 0);
  check('no hash → default title', landing.title === 'Works Pins', landing.title);

  /* Coming back to the bare URL resumes the collection last edited, because the
   board saves as you go. */
  await page.goto(`${url}#pins=5109,4714,murple,24,Resume+me`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  const resumed = await page.evaluate(() => ({
    pins: document.querySelectorAll('.pin').length,
    title: document.getElementById('spotTitle').textContent,
  }));
  check(
    'the bare URL resumes the last collection',
    resumed.pins === 1 && resumed.title === 'Murple 24',
    JSON.stringify(resumed),
  );

  /* leave the next section a clean slate */
  await resetBoard();
  await page.goto(url, { waitUntil: 'load' });

  /* 3b — the card can be tucked away and brought back */
  await page.goto(`${url}#pins=5109,4714,murple,24,Nice+crimp`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  await page.click('#cardHide');
  const hiddenCard = await page.evaluate(() => ({
    card: document.getElementById('card').hidden,
    show: !document.getElementById('cardShow').hidden,
    text: document.getElementById('cardShow').textContent.trim(),
    inTools: Boolean(document.getElementById('cardShow').closest('.map-tools')),
    focus: document.activeElement.id,
  }));
  check('hide button tucks the card away', hiddenCard.card && hiddenCard.show, JSON.stringify(hiddenCard));
  check('the details toggle joins the map tools', hiddenCard.inTools, JSON.stringify(hiddenCard));
  check('a details button is left behind', hiddenCard.text === 'Details', hiddenCard.text);
  const desktopShow = await page.evaluate(() => {
    const el = document.getElementById('cardShow');
    const rect = el.getBoundingClientRect();
    return {
      position: getComputedStyle(el).position,
      left: Math.round(rect.left),
      bottom: Math.round(window.innerHeight - rect.bottom),
      label: getComputedStyle(el.querySelector('span')).display !== 'none',
    };
  });
  check(
    'desktop → details floats bottom-left with its label',
    desktopShow.position === 'fixed' && desktopShow.left === 18 && desktopShow.bottom === 18 && desktopShow.label,
    JSON.stringify(desktopShow),
  );
  await page.click('#cardShow');
  const restoredCard = await page.evaluate(() => ({
    card: !document.getElementById('card').hidden,
    show: document.getElementById('cardShow').hidden,
    focus: document.activeElement.id,
  }));
  check('details button brings the card back', restoredCard.card && restoredCard.show);
  check(
    'focus follows the toggle',
    hiddenCard.focus === 'cardShow' && restoredCard.focus === 'cardHide',
    `${hiddenCard.focus} → ${restoredCard.focus}`,
  );

  /* A card that has been put away stays away as the selection moves: the ring and
   the counter answer the tap, not the panel. */
  await page.goto(`${url}#pins=5109,4714,murple,24,Nice+crimp;3100,6200,green,7`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  await page.click('#cardHide');
  await idle();
  const secondBubble = await page.evaluate(() => {
    const r = document.querySelectorAll('.pin__bubble')[1].getBoundingClientRect();
    return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
  });
  await page.mouse.click(secondBubble.x, secondBubble.y);
  await idle();
  const keptAway = await page.evaluate(() => ({
    card: document.getElementById('card').hidden,
    show: !document.getElementById('cardShow').hidden,
    title: document.getElementById('spotTitle').textContent,
    selected: document.querySelectorAll('.pin.is-selected').length,
  }));
  check(
    'a collapsed card stays collapsed when another pin is picked',
    keptAway.card && keptAway.show && keptAway.title === 'Green 7' && keptAway.selected === 1,
    JSON.stringify(keptAway),
  );

  /* Saving a pin is not a request for the card either. */
  await page.click('#addBtn');
  await idle();
  const addSpot = await page.evaluate(() => {
    const vp = document.getElementById('viewport').getBoundingClientRect();
    return { x: Math.round(vp.left + vp.width * 0.5), y: Math.round(vp.top + vp.height * 0.55) };
  });
  await page.mouse.click(addSpot.x, addSpot.y);
  await page.waitForSelector('#composer[open]');
  await page.click('#savePin');
  await idle();
  const savedAway = await page.evaluate(() => ({
    pins: document.querySelectorAll('.pin').length,
    card: document.getElementById('card').hidden,
  }));
  check(
    'saving a pin leaves a collapsed card collapsed',
    savedAway.pins === 3 && savedAway.card,
    JSON.stringify(savedAway),
  );
  const railTidy = await page.evaluate(() => {
    const tidy = document.getElementById('tidyBtn');
    return {
      hidden: tidy.hidden,
      inRail: tidy.parentElement === document.querySelector('.map-tools'),
      label: tidy.textContent.trim(),
    };
  });
  check(
    'Tidy appears directly in the rail once there are two pins',
    !railTidy.hidden && railTidy.inRail && railTidy.label === 'Tidy',
    JSON.stringify(railTidy),
  );

  /* A tap on the plan that isn't on a pin lets go of it: the ring, the card and
   the selection in the link all go. */
  const twoPins = `${url}#pins=5109,4714,murple,24,Nice+crimp;3100,6200,green,7`;
  const emptyPlan = async () => {
    return page.evaluate(() => {
      const vp = document.getElementById('viewport').getBoundingClientRect();
      return { x: Math.round(vp.left + vp.width * 0.78), y: Math.round(vp.top + vp.height * 0.28) };
    });
  };
  await page.goto('about:blank');
  await page.goto(twoPins, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  if (await page.evaluate(() => document.getElementById('card').hidden)) {
    await page.click('#cardShow');
    await idle();
  }
  const openPlan = await emptyPlan();
  await page.mouse.click(openPlan.x, openPlan.y);
  await idle();
  const letGo = await page.evaluate(() => ({
    pins: document.querySelectorAll('.pin').length,
    selected: document.querySelectorAll('.pin.is-selected').length,
    card: document.getElementById('card').hidden,
    chip: document.getElementById('cardShow').hidden,
    sel: /sel=/.test(location.hash),
    note: !document.getElementById('boardNote').hidden,
    noteName: document.getElementById('boardName').textContent,
    noteMeta: document.getElementById('boardCreated').textContent,
    noteAdd: !document.getElementById('boardAdd').hidden,
  }));
  check(
    'a tap on the plan lets the pin go',
    letGo.pins === 2 && letGo.selected === 0 && letGo.card && letGo.chip && !letGo.sel,
    JSON.stringify(letGo),
  );
  check(
    'with nothing selected the margin note names the board and offers Add pin',
    letGo.note && /^Shared collection/.test(letGo.noteName) && /Made .* - 2 pins/.test(letGo.noteMeta) && letGo.noteAdd,
    JSON.stringify(letGo),
  );
  const boardHideShown = await page.evaluate(() => !document.getElementById('boardHide').hidden);
  await page.click('#boardHide');
  await idle();
  const noteTucked = await page.evaluate(() => ({
    note: document.getElementById('boardNote').hidden,
    card: document.getElementById('card').hidden,
    show: !document.getElementById('cardShow').hidden,
    label: document.getElementById('cardShow').getAttribute('aria-label'),
    focus: document.activeElement.id,
  }));
  check(
    'the collection card can be tucked away from its own chevron',
    boardHideShown &&
      noteTucked.note &&
      noteTucked.card &&
      noteTucked.show &&
      noteTucked.label === 'Show collection details' &&
      noteTucked.focus === 'cardShow',
    JSON.stringify({ boardHideShown, noteTucked }),
  );
  await page.click('#cardShow');
  await idle();
  const noteReturned = await page.evaluate(() => ({
    note: !document.getElementById('boardNote').hidden,
    show: document.getElementById('cardShow').hidden,
    hide: !document.getElementById('boardHide').hidden,
  }));
  check(
    'Details brings the collection card back after its chevron tucked it away',
    noteReturned.note && noteReturned.show && noteReturned.hide,
    JSON.stringify(noteReturned),
  );

  /* The collapse choice also covers the collection note: with the card tucked
     away, letting the pin go leaves Details in the note's place. */
  await page.goto('about:blank');
  await page.goto(twoPins, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  if (await page.evaluate(() => document.getElementById('card').hidden)) {
    await page.click('#cardShow');
    await idle();
  }
  await page.click('#cardHide');
  await idle();
  const collapsedPlan = await emptyPlan();
  await page.mouse.click(collapsedPlan.x, collapsedPlan.y);
  await idle();
  const collapsedNote = await page.evaluate(() => {
    const show = document.getElementById('cardShow');
    return {
      selected: document.querySelectorAll('.pin.is-selected').length,
      card: document.getElementById('card').hidden,
      note: document.getElementById('boardNote').hidden,
      show: !show.hidden,
      label: show.getAttribute('aria-label'),
      title: show.title,
      controls: show.getAttribute('aria-controls'),
    };
  });
  check(
    'a collapsed card also keeps the collection note tucked away when the pin is let go',
    collapsedNote.selected === 0 &&
      collapsedNote.card &&
      collapsedNote.note &&
      collapsedNote.show &&
      collapsedNote.label === 'Show collection details' &&
      collapsedNote.title === 'Show collection details' &&
      collapsedNote.controls === 'boardNote',
    JSON.stringify(collapsedNote),
  );
  await page.click('#cardShow');
  await idle();
  const noteBack = await page.evaluate(() => ({
    note: !document.getElementById('boardNote').hidden,
    show: document.getElementById('cardShow').hidden,
    add: !document.getElementById('boardAdd').hidden,
    focus: document.activeElement.id,
  }));
  check(
    'details brings the collapsed collection note back',
    noteBack.note && noteBack.show && noteBack.add && noteBack.focus === 'boardAdd',
    JSON.stringify(noteBack),
  );

  /* The board resumes on a bare URL, so start this section from nothing. */
  await resetBoard();

  await page.goto(url, { waitUntil: 'load' });

  const emptyRail = await page.evaluate(() => {
    const tools = document.querySelector('.map-tools').getBoundingClientRect();
    const saved = document.getElementById('savedBtn').getBoundingClientRect();
    const zoom = getComputedStyle(document.querySelector('.zoom'));
    return {
      toolsGap: Math.round(window.innerHeight - tools.bottom),
      savedGap: Math.round(window.innerHeight - saved.bottom),
      zoomHidden: zoom.opacity === '0' && zoom.pointerEvents === 'none',
    };
  });
  check(
    'with an empty board the rail sits on the bottom edge, clear of hidden zoom controls',
    emptyRail.toolsGap === 18 && emptyRail.savedGap === 18 && emptyRail.zoomHidden,
    JSON.stringify(emptyRail),
  );

  const freshNote = await page.evaluate(() => ({
    name: document.getElementById('boardName').textContent,
    createdHidden: document.getElementById('boardCreated').hidden,
    hideCollapse: document.getElementById('boardHide').hidden,
  }));
  check(
    'a brand new board has no date or collapse control until it is named',
    freshNote.name === 'New collection' && freshNote.createdHidden && freshNote.hideCollapse,
    JSON.stringify(freshNote),
  );
  await page.click('#boardName');
  await idle();
  await page.type('#boardNameInput', 'Solo board');
  await page.keyboard.press('Enter');
  await idle();
  const freshNamed = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    const current = store.items.find((entry) => entry.id === store.current);
    return {
      name: current?.name,
      createdAt: current?.createdAt || 0,
      title: document.getElementById('boardName').textContent,
      created: document.getElementById('boardCreated').textContent,
      createdHidden: document.getElementById('boardCreated').hidden,
    };
  });
  check(
    'naming a new board from its card creates the collection and its date',
    freshNamed.name === 'Solo board' &&
      freshNamed.createdAt > 0 &&
      freshNamed.title === 'Solo board' &&
      !freshNamed.createdHidden &&
      /^Made .* - Empty$/.test(freshNamed.created),
    JSON.stringify(freshNamed),
  );

  /* 4 - tap the plan, compose, create a link */
  const box = await page.evaluate(() => {
    const r = document.getElementById('stage').getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
  const tapX = box.x + box.w * 0.31;
  const tapY = box.y + box.h * 0.62;
  await page.mouse.click(tapX, tapY);
  await page.waitForSelector('#composer[open]');
  const composer = await page.evaluate(() => {
    const rect = document.getElementById('composer').getBoundingClientRect();
    return {
      open: document.getElementById('composer').open,
      title: document.getElementById('composerTitle').textContent,
      where: document.getElementById('composerWhere').textContent,
      draft: document.querySelectorAll('.pin--draft').length,
      colours: document.querySelectorAll('.colour').length,
      button: document.getElementById('savePin').textContent,
      nextButton: document.getElementById('nextPinBtn').textContent,
      nextHidden: document.getElementById('nextPinBtn').hidden,
      cardHidden: document.getElementById('card').hidden,
      noteHidden: document.getElementById('boardNote').hidden,
      pickbarHidden: document.getElementById('pickbar').hidden,
      left: Math.round(rect.left),
      bottom: Math.round(window.innerHeight - rect.bottom),
    };
  });
  check('tap → composer opens', composer.open && composer.title === 'New Pin');
  check(
    'the composer takes the margin note’s place as the only panel',
    composer.cardHidden &&
      composer.noteHidden &&
      composer.pickbarHidden &&
      composer.left === 18 &&
      composer.bottom === 18,
    JSON.stringify(composer),
  );
  check('composer names the area', /near /.test(composer.where), composer.where);
  check('composer previews a draft pin', composer.draft === 1);
  check('composer lists 9 colours + off-piste', composer.colours === 10, String(composer.colours));
  check(
    'the new-pin composer offers Add and Next Pin',
    composer.button === 'Add' && composer.nextButton === 'Next Pin' && !composer.nextHidden,
    JSON.stringify({ save: composer.button, next: composer.nextButton, hidden: composer.nextHidden }),
  );

  const swatches = await page.evaluate(() => ({
    order: [...document.querySelectorAll('.colour')].map((b) => b.querySelector('.colour__label').textContent),
    murple: getComputedStyle(document.querySelector('[data-colour="murple"] .colour__disc'))
      .getPropertyValue('--swatch-bg')
      .replace(/\s+/g, ' ')
      .trim(),
    origin: getComputedStyle(document.querySelector('[data-colour="wasp"] .colour__disc')).backgroundOrigin,
  }));
  check(
    'colour order is blue → yellow with off-piste first',
    swatches.order.join(',') === 'Off-piste,Blue,Green,Purple,Red,Irn Bru,Mint,Wasp,Murple,Yellow',
    swatches.order.join(','),
  );
  check(
    'murple is purple + mint',
    swatches.murple.includes('#7a4fa3') && swatches.murple.includes('#57b79a'),
    swatches.murple,
  );
  check('two-tone discs paint the full border box', swatches.origin === 'border-box', swatches.origin);

  await page.click('#colourChip');
  const colourPickerOpen = await page.evaluate(() => {
    const number = document.getElementById('number');
    return {
      hidden: document.getElementById('colourPicker').hidden,
      expanded: document.getElementById('colourChip').getAttribute('aria-expanded'),
      noteFirst: document.getElementById('pinForm').querySelector('textarea, input')?.id === 'caption',
      descriptionLabel: document
        .querySelector('#caption')
        .closest('label')
        .querySelector('.field__label')
        .textContent.trim(),
      numberInline: Boolean(number.closest('#numberChip')),
      chips: [document.getElementById('colourChipText').textContent, number.value || number.placeholder],
    };
  });
  check(
    'the description is the first field, with circuit and an inline number chip',
    colourPickerOpen.noteFirst &&
      colourPickerOpen.descriptionLabel === 'Description optional' &&
      colourPickerOpen.numberInline &&
      colourPickerOpen.chips.join('/') === 'Off-piste/None',
    JSON.stringify(colourPickerOpen),
  );
  check(
    'a chip opens its editor only when asked',
    !colourPickerOpen.hidden && colourPickerOpen.expanded === 'true',
    JSON.stringify(colourPickerOpen),
  );
  await page.click('[data-colour="green"]');
  const colourPickerClosed = await page.evaluate(() => ({
    hidden: document.getElementById('colourPicker').hidden,
    expanded: document.getElementById('colourChip').getAttribute('aria-expanded'),
    chip: document.getElementById('colourChipText').textContent,
  }));
  check(
    'choosing a swatch fills the chip and closes the palette',
    colourPickerClosed.hidden && colourPickerClosed.expanded === 'false' && colourPickerClosed.chip === 'Green',
    JSON.stringify(colourPickerClosed),
  );
  await page.type('#caption', 'The good crimp');
  await stubClipboard();
  await page.click('#savePin');
  await idle();

  const created = await page.evaluate(() => {
    const hash = location.hash;
    const [heading, payload = ''] = hash.replace(/^#/, '').split('=');
    const fields = payload.split('&')[0].split(';')[0].split(',');
    const codes = {
      b: 'blue',
      g: 'green',
      p: 'purple',
      r: 'red',
      i: 'irn-bru',
      m: 'mint',
      w: 'wasp',
      u: 'murple',
      y: 'yellow',
      o: '',
    };
    return {
      hash,
      x: Number.parseInt(fields[0], 36) / 10000,
      y: Number.parseInt(fields[1], 36) / 10000,
      colour: codes[heading] ?? '',
      number: fields[2] || '',
      caption: fields[3] ? decodeURIComponent(fields[3].replace(/\+/g, '%20')) : '',
      dialogOpen: document.getElementById('composer').open,
      pinLabel: document.querySelector('.pin')?.getAttribute('aria-label') || '',
      selected: document.querySelectorAll('.pin.is-selected').length,
      pinCount: document.querySelectorAll('.pin').length,
      draftCount: document.querySelectorAll('.pin--draft').length,
      toast: document.getElementById('toast').textContent,
      copied: window.__copied,
    };
  });
  await page.evaluate(() => {
    delete navigator.clipboard;
  });
  check(
    'create → hash has the coordinate',
    Math.abs(created.x - 0.31 * (box.w / box.w)) >= 0 && created.x > 0.25 && created.x < 0.37,
    created.hash,
  );
  check('create → colour in hash', created.colour === 'green', String(created.colour));
  check('create → first pin in a fresh circuit starts at 1', created.number === '1', created.number);
  check('create → caption in hash', created.caption === 'The good crimp', String(created.caption));
  check('create → dialog closed', !created.dialogOpen);
  check(
    'create → board stays still without selecting the new pin',
    created.selected === 0 && /^Green 1 pin at /.test(created.pinLabel),
    JSON.stringify({ selected: created.selected, label: created.pinLabel }),
  );
  check('create → single pin, no draft', created.pinCount === 1 && created.draftCount === 0);
  check('create → toast confirms the pin', /pinned/.test(created.toast), created.toast);
  check('create → does not copy the link to the clipboard', created.copied === null, String(created.copied));
  const generatedHash = created.hash;

  /* 4b — a note naming a circuit picks the colour when none is chosen */
  async function openComposerAt(fx, fy) {
    /* A tap only opens the composer on an empty board. */
    await resetBoard();
    await page.goto(url, { waitUntil: 'load' });
    const at = await page.evaluate(
      (rx, ry) => {
        const r = document.getElementById('stage').getBoundingClientRect();
        return { x: r.x + r.width * rx, y: r.y + r.height * ry };
      },
      fx,
      fy,
    );
    await page.mouse.click(at.x, at.y);
    await page.waitForSelector('#composer[open]');
  }

  await openComposerAt(0.45, 0.5);
  const untouched = await page.evaluate(() => ({
    selected: document.querySelector('.colour.is-selected')?.dataset.colour,
    hint: document.getElementById('colourHint').hidden,
  }));
  check('composer starts on off-piste', untouched.selected === '' && untouched.hint);

  await page.type('#caption', 'Irn Bru 24 with the hard side pull move');
  await idle();
  const detected = await page.evaluate(() => ({
    selected: document.querySelector('.colour.is-selected')?.dataset.colour,
    hint: document.getElementById('colourHint').hidden ? '' : document.getElementById('colourHint').textContent,
    number: document.getElementById('number').value,
    numberLabel: document.getElementById('number').getAttribute('aria-label'),
    draftNumber: document.querySelector('.pin--draft .pin__num')?.textContent || '',
    chips: [document.getElementById('colourChipText').textContent, document.getElementById('number').value],
    detectedChips: document.querySelectorAll('.meta-chip.is-detected').length,
    noteSuffix: getComputedStyle(document.querySelector('.meta-chip.is-detected .meta-chip__key'), '::after').content,
  }));
  check('note names Irn Bru → swatch selected', detected.selected === 'irn-bru', String(detected.selected));
  check(
    'the note fills both chips and marks them as picked up from it',
    detected.chips.join('/') === 'Irn Bru/24' && detected.detectedChips === 2,
    JSON.stringify(detected),
  );
  check(
    'the detected chip carries its description suffix',
    detected.noteSuffix === '" - description"',
    detected.noteSuffix,
  );
  check('detection is explained', /Irn Bru/.test(detected.hint), detected.hint);
  check('note supplies the first number', detected.number === '24', detected.number);
  check('the number is explained', /description/.test(detected.numberLabel), detected.numberLabel);
  check('the number shows on the draft pin', detected.draftNumber === '24', detected.draftNumber);

  await page.click('#savePin');
  await idle();
  const detectedHash = await page.evaluate(() => location.hash);
  const [detectedCode, detectedPayload = ''] = detectedHash.replace(/^#/, '').split('=');
  const detectedFields = detectedPayload.split('&')[0].split(';')[0].split(',');
  check('detected colour travels in the link', detectedCode === 'i', detectedHash);
  check('detected number travels in the link', detectedFields[2] === 'o', detectedHash);
  const numbered = await page.evaluate(() => ({
    pinLabel: document.querySelector('.pin')?.getAttribute('aria-label') || '',
    pinNumber: document.querySelector('.pin .pin__num')?.textContent || '',
  }));
  check(
    'detected circuit and number show on the pin',
    /^Irn Bru 24 pin at /.test(numbered.pinLabel),
    numbered.pinLabel,
  );
  check('number shows on the pin', numbered.pinNumber === '24', JSON.stringify(numbered));

  await page.goto(`${url}${detectedHash}`, { waitUntil: 'load' });
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  const numberedRoundTrip = await page.evaluate(() => ({
    title: document.getElementById('spotTitle').textContent,
    pinNumber: document.querySelector('.pin .pin__num')?.textContent || '',
  }));
  check(
    'number survives the round-trip',
    numberedRoundTrip.title === 'Irn Bru 24' && numberedRoundTrip.pinNumber === '24',
    JSON.stringify(numberedRoundTrip),
  );

  await openComposerAt(0.5, 0.55);
  await page.click('#colourChip');
  await page.click('[data-colour=""]');
  await page.type('#caption', 'Blue 12');
  const explicit = await page.evaluate(() => ({
    selected: document.querySelector('.colour.is-selected')?.dataset.colour,
    hint: document.getElementById('colourHint').hidden,
  }));
  check('an explicit off-piste is never overridden', explicit.selected === '' && explicit.hint);

  await openComposerAt(0.55, 0.45);
  await page.type('#caption', 'Blue 12');
  await idle();
  const pickedUp = await page.evaluate(() => document.querySelector('.colour.is-selected')?.dataset.colour);
  await page.evaluate(() => {
    const field = document.getElementById('caption');
    field.value = '';
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const cleared = await page.evaluate(() => ({
    selected: document.querySelector('.colour.is-selected')?.dataset.colour,
    hint: document.getElementById('colourHint').hidden,
  }));
  check('typing a colour selects it', pickedUp === 'blue', String(pickedUp));
  check('deleting the word returns to off-piste', cleared.selected === '' && cleared.hint);

  /* 4c — a typed number is never overwritten by the note */
  await openComposerAt(0.65, 0.5);
  await page.click('#numberChip');
  const numberInline = await page.evaluate(() => {
    const input = document.getElementById('number');
    const row = document.querySelector('.meta-row').getBoundingClientRect();
    const rect = input.getBoundingClientRect();
    return {
      inChip: input.closest('#numberChip') === document.getElementById('numberChip'),
      inRow: input.closest('.meta-row') === document.querySelector('.meta-row'),
      noEditor: !document.getElementById('numberEditor'),
      noNumberPop: !document.querySelector('.meta-pop--number'),
      colourHidden: document.getElementById('colourPicker').hidden,
      focused: document.activeElement.id,
      insideRow: rect.left >= row.left && rect.right <= row.right && rect.top >= row.top && rect.bottom <= row.bottom,
    };
  });
  check(
    'the number is edited inline inside its chip, with no second box',
    numberInline.inChip &&
      numberInline.inRow &&
      numberInline.noEditor &&
      numberInline.noNumberPop &&
      numberInline.colourHidden &&
      numberInline.focused === 'number' &&
      numberInline.insideRow,
    JSON.stringify(numberInline),
  );
  await page.type('#number', '7');
  await page.click('#caption');
  await page.type('#caption', 'murple 24');
  const manualNumber = await page.evaluate(() => {
    const input = document.getElementById('number');
    return {
      number: input.value,
      numberLabel: input.getAttribute('aria-label'),
      detected: document.getElementById('numberChip').classList.contains('is-detected'),
      colour: document.querySelector('.colour.is-selected')?.dataset.colour,
      draft: document.querySelector('.pin--draft .pin__num')?.textContent || '',
      inline: Boolean(input.closest('#numberChip')),
    };
  });
  check(
    'a typed number wins over the note',
    manualNumber.number === '7' && manualNumber.draft === '7',
    JSON.stringify(manualNumber),
  );
  check(
    'typing in the note leaves the typed number in its inline field',
    manualNumber.inline && manualNumber.number === '7' && !manualNumber.detected,
    JSON.stringify(manualNumber),
  );
  check(
    'a typed number is not flagged as detected',
    !manualNumber.detected && !/description/.test(manualNumber.numberLabel),
    manualNumber.numberLabel,
  );
  check('the colour is still picked up', manualNumber.colour === 'murple', String(manualNumber.colour));

  await page.evaluate(() => {
    const field = document.getElementById('caption');
    field.value = 'murple';
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const keptNumber = await page.evaluate(() => ({
    number: document.getElementById('number').value,
    caption: document.getElementById('caption').value,
  }));
  check('removing the digits leaves the typed number', keptNumber.number === '7', JSON.stringify(keptNumber));
  await page.click('#savePin');
  await idle();
  const manualHash = await page.evaluate(() => location.hash);
  const [manualCode, manualPayload = ''] = manualHash.replace(/^#/, '').split('=');
  const manualFields = manualPayload.split('&')[0].split(';')[0].split(',');
  check('typed number travels in the link', manualCode === 'u' && manualFields[2] === '7', manualHash);

  /* 5 — that link reopens the same pin */
  await page.goto(`${url}${generatedHash}`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await page.waitForFunction(() => !document.getElementById('stage').classList.contains('is-animating'), {
    timeout: 4000,
  });
  const reopened = await page.evaluate(() => ({
    title: document.getElementById('spotTitle').textContent,
    caption: document.getElementById('spotCaption').textContent,
    area: document.getElementById('spotArea').textContent,
  }));
  check('round-trip → circuit and default number', reopened.title === 'Green 1', reopened.title);
  check('round-trip → caption', reopened.caption === 'The good crimp', reopened.caption);

  /* 5b — move a pin: only its spot changes, with no composer in the way */
  const beforeMove = await page.evaluate(() => {
    return {
      caption: document.getElementById('spotCaption').textContent,
      title: document.getElementById('spotTitle').textContent,
    };
  });
  await cardAction(page, 'moveBtn');
  const picking = await page.evaluate(() => ({
    visible: !document.getElementById('pickbar').hidden,
    text: document.getElementById('pickText').textContent,
    cardHidden: document.getElementById('card').hidden,
    noteHidden: document.getElementById('boardNote').hidden,
  }));
  check('move → picking prompt', picking.visible && picking.text === 'Tap a new spot', picking.text);
  check(
    'picking replaces the card in the same margin note',
    picking.cardHidden && picking.noteHidden,
    JSON.stringify(picking),
  );

  /* While picking, existing pins are not targets, so a tap meant for the plan
   cannot select (or hover) the pin it lands beside. */
  const pinsInert = await page.evaluate(() => {
    const pin = document.querySelector('.pin');
    if (!pin) return { present: false };
    const body = document.body.classList.contains('is-picking');
    const style = getComputedStyle(pin);
    return {
      present: true,
      picking: body,
      events: style.pointerEvents,
      hoverable: pin.matches(':hover') ? 'hover-capable' : 'not-hovered',
    };
  });
  check(
    'picking → existing pins stop taking pointer events',
    pinsInert.present && pinsInert.picking && pinsInert.events === 'none',
    JSON.stringify(pinsInert),
  );

  const spot = await page.evaluate(() => {
    const vp = document.getElementById('viewport').getBoundingClientRect();
    const x = vp.left + vp.width * 0.6;
    const y = vp.top + vp.height * 0.35;
    const stage = document.getElementById('stage').getBoundingClientRect();
    return { x, y, nx: (x - stage.left) / stage.width, ny: (y - stage.top) / stage.height };
  });
  await page.mouse.click(spot.x, spot.y);
  await idle();
  const moved = await page.evaluate(() => {
    const fields = location.hash
      .replace(/^#[^=]*=/, '')
      .split('&')[0]
      .split(';')[0]
      .split(',');
    return {
      hash: location.hash,
      x: Number.parseInt(fields[0], 36) / 10000,
      y: Number.parseInt(fields[1], 36) / 10000,
      caption: document.getElementById('spotCaption').textContent,
      title: document.getElementById('spotTitle').textContent,
      composerOpen: document.getElementById('composer').open,
      pickbar: !document.getElementById('pickbar').hidden,
    };
  });
  check('move → does not open the composer', !moved.composerOpen, JSON.stringify(moved));
  check(
    'move → coordinate changes to the new spot',
    Math.abs(moved.x - spot.nx) < 0.01 && Math.abs(moved.y - spot.ny) < 0.01,
    `${moved.hash} vs ${spot.nx.toFixed(3)},${spot.ny.toFixed(3)}`,
  );
  check(
    'move → details stay put',
    moved.caption === 'The good crimp' && moved.title === beforeMove.title,
    JSON.stringify(moved),
  );
  check('move → picking mode ends', !moved.pickbar);

  /* 5c — edit a pin: compose straight from the menu without moving it */
  const beforeEditHash = moved.hash;
  await cardAction(page, 'editBtn');
  await page.waitForSelector('#composer[open]');
  await idle();
  const edit = await page.evaluate(() => ({
    title: document.getElementById('composerTitle').textContent,
    caption: document.getElementById('caption').value,
    selected: document.querySelector('.colour.is-selected')?.dataset.colour,
    button: document.getElementById('savePin').textContent,
    pickbar: !document.getElementById('pickbar').hidden,
  }));
  check(
    'edit → composer opens straight from the menu',
    edit.title === 'Edit Pin' && edit.caption === 'The good crimp',
    JSON.stringify(edit),
  );
  check('edit → colour preselected', edit.selected === 'green', String(edit.selected));
  check('edit → button says update', edit.button === 'Update Pin', edit.button);
  check('edit → does not enter picking mode', !edit.pickbar);

  await page.evaluate(() => {
    document.getElementById('caption').value = 'Edited in place';
  });
  await page.click('#savePin');
  await idle();
  const edited = await page.evaluate(() => {
    const fields = location.hash
      .replace(/^#[^=]*=/, '')
      .split('&')[0]
      .split(';')[0]
      .split(',');
    return {
      hash: location.hash,
      x: Number.parseInt(fields[0], 36) / 10000,
      y: Number.parseInt(fields[1], 36) / 10000,
      caption: document.getElementById('spotCaption').textContent,
      pickbar: !document.getElementById('pickbar').hidden,
    };
  });
  check(
    'edit → pin stays where it is',
    Math.abs(edited.x - moved.x) < 0.001 && Math.abs(edited.y - moved.y) < 0.001,
    `${beforeEditHash} -> ${edited.hash}`,
  );
  check('edit → caption updated', edited.caption === 'Edited in place', edited.caption);
  check('edit → not picking after saving', !edited.pickbar);

  /* 5c — keyboard path */
  await resetBoard();
  await page.goto(url, { waitUntil: 'load' });
  await page.focus('#viewport');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#composer[open]');
  const kb = await page.evaluate(() => ({
    open: document.getElementById('composer').open,
    title: document.getElementById('composerTitle').textContent,
  }));
  check('keyboard → Enter on the map opens the composer', kb.open && kb.title === 'New Pin');
  await page.keyboard.press('Escape');
  await idle();
  const kbClosed = await page.evaluate(() => ({
    open: document.getElementById('composer').open,
    draft: document.querySelectorAll('.pin--draft').length,
  }));
  check('keyboard → Escape closes and clears the draft', !kbClosed.open && kbClosed.draft === 0);

  /* 5d - a half-written pin is kept as a page-session draft, restored on
     reopen, and only cleared by saving, explicit discard or reload. */
  const freshDraftBoard = async () => {
    await resetBoard();
    await page.goto(url, { waitUntil: 'load' });
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('#dropBtn');
    await idle();
  };
  const planPoint = (fx, fy) =>
    page.evaluate(
      (rx, ry) => {
        const r = document.getElementById('stage').getBoundingClientRect();
        return { x: r.x + r.width * rx, y: r.y + r.height * ry };
      },
      fx,
      fy,
    );

  await freshDraftBoard();
  const draftStart = await planPoint(0.42, 0.5);
  await page.mouse.click(draftStart.x, draftStart.y);
  await page.waitForSelector('#composer[open]');
  const emptyComposer = await page.evaluate(() => ({
    discardHidden: document.getElementById('discardDraftBtn').hidden,
    closeLabel: document.querySelector('#composer .sheet__foot [data-close]').textContent.trim(),
  }));
  check(
    'a fresh empty composer offers Close and no Discard draft',
    emptyComposer.discardHidden && emptyComposer.closeLabel === 'Close',
    JSON.stringify(emptyComposer),
  );

  await page.type('#caption', 'Blue 24 project line');
  await idle();
  const typedDraft = await page.evaluate(() => ({
    caption: document.getElementById('caption').value,
    colour: document.querySelector('.colour.is-selected')?.dataset.colour,
    number: document.getElementById('number').value,
    where: document.getElementById('composerWhere').textContent,
    discardHidden: document.getElementById('discardDraftBtn').hidden,
  }));
  check(
    'typing reveals Discard draft and fills the detected circuit and number',
    typedDraft.caption === 'Blue 24 project line' &&
      typedDraft.colour === 'blue' &&
      typedDraft.number === '24' &&
      !typedDraft.discardHidden,
    JSON.stringify(typedDraft),
  );

  await page.keyboard.press('Escape');
  await idle();
  const keptDraft = await page.evaluate(() => ({
    open: document.getElementById('composer').open,
    preview: document.querySelectorAll('.pin--draft').length,
    pins: document.querySelectorAll('.pin').length,
    stored: localStorage.getItem('pinboard.collections.v1'),
    toast: document.getElementById('toastText').textContent,
    action: document.getElementById('toastAction').hidden ? '' : document.getElementById('toastAction').textContent,
    actionShown: document.getElementById('toast').classList.contains('is-on'),
  }));
  check(
    'closing with text keeps a session draft and offers Discard in the toast',
    !keptDraft.open &&
      keptDraft.preview === 0 &&
      keptDraft.pins === 0 &&
      keptDraft.stored === null &&
      /^Draft kept/i.test(keptDraft.toast) &&
      keptDraft.action === 'Discard' &&
      keptDraft.actionShown,
    JSON.stringify(keptDraft),
  );

  await page.click('#dropBtn');
  await idle();
  const restoredNew = await page.evaluate(() => ({
    open: document.getElementById('composer').open,
    caption: document.getElementById('caption').value,
    colour: document.querySelector('.colour.is-selected')?.dataset.colour,
    number: document.getElementById('number').value,
    where: document.getElementById('composerWhere').textContent,
    title: document.getElementById('composerTitle').textContent,
    draftNoteHidden: document.getElementById('composerDraftNote').hidden,
    discardHidden: document.getElementById('discardDraftBtn').hidden,
    preview: document.querySelectorAll('.pin--draft').length,
    pickbarHidden: document.getElementById('pickbar').hidden,
  }));
  check(
    'reopening the composer restores the new-pin draft without picking again',
    restoredNew.open &&
      restoredNew.caption === typedDraft.caption &&
      restoredNew.colour === 'blue' &&
      restoredNew.number === '24' &&
      restoredNew.where === typedDraft.where &&
      restoredNew.title === 'New Pin' &&
      !restoredNew.draftNoteHidden &&
      !restoredNew.discardHidden &&
      restoredNew.preview === 1 &&
      restoredNew.pickbarHidden,
    JSON.stringify(restoredNew),
  );

  await page.click('#composer .iconbtn[data-close]');
  await idle();
  const otherSpot = await planPoint(0.58, 0.62);
  await page.mouse.click(otherSpot.x, otherSpot.y);
  await page.waitForSelector('#composer[open]');
  await idle();
  const restoredFromTap = await page.evaluate(() => ({
    open: document.getElementById('composer').open,
    caption: document.getElementById('caption').value,
    where: document.getElementById('composerWhere').textContent,
  }));
  check(
    'closing by X keeps the draft and tapping a new spot reopens the saved spot',
    restoredFromTap.open &&
      restoredFromTap.caption === typedDraft.caption &&
      restoredFromTap.where === typedDraft.where,
    JSON.stringify(restoredFromTap),
  );

  await page.click('#savePin');
  await idle();
  const savedDraftPin = await page.evaluate(() => ({
    pinCount: document.querySelectorAll('.pin').length,
    pinLabel: document.querySelector('.pin')?.getAttribute('aria-label') || '',
    selected: document.querySelectorAll('.pin.is-selected').length,
    hash: location.hash,
    open: document.getElementById('composer').open,
    toast: document.getElementById('toastText').textContent,
  }));
  check(
    'saving the restored draft clears it and adds the pin',
    savedDraftPin.pinCount === 1 &&
      /^Blue 24 pin at /.test(savedDraftPin.pinLabel) &&
      savedDraftPin.hash.includes('Blue+24+project+line') &&
      savedDraftPin.selected === 0 &&
      !savedDraftPin.open &&
      /pinned/i.test(savedDraftPin.toast),
    JSON.stringify(savedDraftPin),
  );
  await page.click('#addBtn');
  await idle();
  const afterSaveOpen = await page.evaluate(() => ({
    composer: document.getElementById('composer').open,
    pickbar: !document.getElementById('pickbar').hidden,
  }));
  check(
    'a saved draft does not come back on the next Add pin',
    !afterSaveOpen.composer && afterSaveOpen.pickbar,
    JSON.stringify(afterSaveOpen),
  );
  await page.keyboard.press('Escape');
  await idle();

  /* Toast Discard, backdrop close and the footer Discard draft button. */
  await freshDraftBoard();
  const discardStart = await planPoint(0.45, 0.48);
  await page.mouse.click(discardStart.x, discardStart.y);
  await page.waitForSelector('#composer[open]');
  await page.type('#caption', 'Throwaway draft');
  await page.keyboard.press('Escape');
  await idle();
  await page.click('#toastAction');
  await idle();
  await page.click('#dropBtn');
  await idle();
  const toastDiscard = await page.evaluate(() => ({
    composer: document.getElementById('composer').open,
    pickbar: !document.getElementById('pickbar').hidden,
  }));
  check(
    'Discard in the toast removes the kept draft',
    !toastDiscard.composer && toastDiscard.pickbar,
    JSON.stringify(toastDiscard),
  );
  await page.keyboard.press('Escape');
  await idle();

  const backdropStart = await planPoint(0.5, 0.45);
  await page.mouse.click(backdropStart.x, backdropStart.y);
  await page.waitForSelector('#composer[open]');
  await page.type('#caption', 'Backdrop draft');
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 500)));
  await page.mouse.click(1200, 100);
  await idle();
  const backdropKept = await page.evaluate(() => ({
    open: document.getElementById('composer').open,
    toast: document.getElementById('toastText').textContent,
  }));
  check(
    'closing by tapping the backdrop keeps the draft too',
    !backdropKept.open && /^Draft kept/i.test(backdropKept.toast),
    JSON.stringify(backdropKept),
  );
  await page.click('#dropBtn');
  await idle();
  const backdropRestored = await page.evaluate(() => document.getElementById('caption').value);
  check('the backdrop-closed draft restores on reopen', backdropRestored === 'Backdrop draft', backdropRestored);
  await page.click('#discardDraftBtn');
  await idle();
  const afterDiscardBtn = await page.evaluate(() => ({
    open: document.getElementById('composer').open,
    discardHidden: document.getElementById('discardDraftBtn').hidden,
  }));
  await page.click('#dropBtn');
  await idle();
  const discardBtnCleared = await page.evaluate(() => ({
    composer: document.getElementById('composer').open,
    pickbar: !document.getElementById('pickbar').hidden,
  }));
  check(
    'Discard draft closes the composer and clears the saved draft',
    !afterDiscardBtn.open && afterDiscardBtn.discardHidden && !discardBtnCleared.composer && discardBtnCleared.pickbar,
    JSON.stringify({ afterDiscardBtn, discardBtnCleared }),
  );
  await page.keyboard.press('Escape');
  await idle();

  /* An empty composer closes silently. */
  await freshDraftBoard();
  await page.click('#dropBtn');
  await idle();
  const silentPick = await planPoint(0.5, 0.5);
  await page.mouse.click(silentPick.x, silentPick.y);
  await page.waitForSelector('#composer[open]');
  await page.keyboard.press('Escape');
  await idle();
  const emptyClosed = await page.evaluate(() => ({
    open: document.getElementById('composer').open,
    toastOn: document.getElementById('toast').classList.contains('is-on'),
  }));
  check(
    'closing an empty composer leaves no draft and no draft toast',
    !emptyClosed.open && !emptyClosed.toastOn,
    JSON.stringify(emptyClosed),
  );

  /* A draft lasts the page session only. */
  await page.click('#dropBtn');
  await idle();
  await page.mouse.click(silentPick.x, silentPick.y);
  await page.waitForSelector('#composer[open]');
  await page.type('#caption', 'Reload draft');
  await page.keyboard.press('Escape');
  await idle();
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#dropBtn');
  await page.mouse.click(silentPick.x, silentPick.y);
  await page.waitForSelector('#composer[open]');
  const afterReload = await page.evaluate(() => ({
    caption: document.getElementById('caption').value,
    discardHidden: document.getElementById('discardDraftBtn').hidden,
  }));
  check(
    'reloading starts without the session draft',
    afterReload.caption === '' && afterReload.discardHidden,
    JSON.stringify(afterReload),
  );
  await page.keyboard.press('Escape');
  await idle();

  /* New-pin drafts follow the page across collection switches. */
  await freshDraftBoard();
  await page.goto(`${url}#u=3xx,3my,o,Start`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  await page.click('#addBtn');
  await idle();
  const switchSpot = await planPoint(0.52, 0.52);
  await page.mouse.click(switchSpot.x, switchSpot.y);
  await page.waitForSelector('#composer[open]');
  await page.type('#caption', 'Across collections');
  await page.keyboard.press('Escape');
  await idle();
  await page.click('#savedBtn');
  await page.waitForSelector('#collections[open]');
  await idle();
  await page.click('#newCollectionBtn');
  await idle();
  await page.click('#newCollectionName', { count: 3 });
  await page.type('#newCollectionName', 'Draft board');
  await page.keyboard.press('Enter');
  await idle();
  await page.waitForSelector('#dropBtn');
  await page.click('#dropBtn');
  await idle();
  const acrossCollections = await page.evaluate(() => ({
    composer: document.getElementById('composer').open,
    caption: document.getElementById('caption').value,
    title: document.getElementById('composerTitle').textContent,
    draftNoteHidden: document.getElementById('composerDraftNote').hidden,
    board: document.getElementById('boardName').textContent,
  }));
  check(
    'a new-pin draft survives switching collections within the page session',
    acrossCollections.composer &&
      acrossCollections.caption === 'Across collections' &&
      acrossCollections.title === 'New Pin' &&
      !acrossCollections.draftNoteHidden &&
      acrossCollections.board === 'Draft board',
    JSON.stringify(acrossCollections),
  );
  await page.click('#discardDraftBtn');
  await idle();

  /* Edit drafts stay with their pin, and saving clears them. */
  await page.goto(`${url}#u=3xx,3my,o,First&g=2e4,4s8,7,Second`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  await cardAction(page, 'editBtn');
  await page.waitForSelector('#composer[open]');
  await idle();
  await page.click('#caption');
  await page.type('#caption', ' half');
  await page.keyboard.press('Escape');
  await idle();
  const editKept = await page.evaluate(() => ({
    open: document.getElementById('composer').open,
    pinCaption: document.getElementById('spotCaption').textContent,
    toast: document.getElementById('toastText').textContent,
  }));
  check(
    'closing an edited pin keeps its draft without changing the pin yet',
    !editKept.open && editKept.pinCaption === 'First' && /^Draft kept/i.test(editKept.toast),
    JSON.stringify(editKept),
  );

  await page.click('#nextPin');
  await idle();
  await cardAction(page, 'editBtn');
  await page.waitForSelector('#composer[open]');
  await idle();
  const otherPinEdit = await page.evaluate(() => ({
    caption: document.getElementById('caption').value,
    discardHidden: document.getElementById('discardDraftBtn').hidden,
    title: document.getElementById('composerTitle').textContent,
    draftNoteHidden: document.getElementById('composerDraftNote').hidden,
  }));
  check(
    'editing another pin starts fresh instead of restoring the wrong draft',
    otherPinEdit.caption === 'Second' &&
      otherPinEdit.discardHidden &&
      otherPinEdit.title === 'Edit Pin' &&
      otherPinEdit.draftNoteHidden,
    JSON.stringify(otherPinEdit),
  );
  await page.keyboard.press('Escape');
  await idle();

  await page.click('#prevPin');
  await idle();
  await cardAction(page, 'editBtn');
  await page.waitForSelector('#composer[open]');
  await idle();
  const editRestored = await page.evaluate(() => ({
    caption: document.getElementById('caption').value,
    discardHidden: document.getElementById('discardDraftBtn').hidden,
    title: document.getElementById('composerTitle').textContent,
    draftNoteHidden: document.getElementById('composerDraftNote').hidden,
    button: document.getElementById('savePin').textContent,
  }));
  check(
    'reopening Edit on the same pin restores its draft',
    editRestored.caption === 'First half' &&
      !editRestored.discardHidden &&
      editRestored.title === 'Edit Pin' &&
      !editRestored.draftNoteHidden &&
      editRestored.button === 'Update Pin',
    JSON.stringify(editRestored),
  );
  await page.click('#savePin');
  await idle();
  const editSaved = await page.evaluate(() => ({
    caption: document.getElementById('spotCaption').textContent,
    pins: document.querySelectorAll('.pin').length,
    toast: document.getElementById('toastText').textContent,
  }));
  check(
    'saving the restored edit clears its draft',
    editSaved.caption === 'First half' && editSaved.pins === 2 && !/^Draft kept/i.test(editSaved.toast),
    JSON.stringify(editSaved),
  );
  await cardAction(page, 'editBtn');
  await page.waitForSelector('#composer[open]');
  await idle();
  const editFreshAfterSave = await page.evaluate(() => ({
    caption: document.getElementById('caption').value,
    discardHidden: document.getElementById('discardDraftBtn').hidden,
    title: document.getElementById('composerTitle').textContent,
    draftNoteHidden: document.getElementById('composerDraftNote').hidden,
  }));
  check(
    'editing again after saving shows the saved pin, not a stale draft',
    editFreshAfterSave.caption === 'First half' &&
      editFreshAfterSave.discardHidden &&
      editFreshAfterSave.title === 'Edit Pin' &&
      editFreshAfterSave.draftNoteHidden,
    JSON.stringify(editFreshAfterSave),
  );
  await page.keyboard.press('Escape');
  await idle();
}
