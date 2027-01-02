/**
 * Sections 6-6b: a shared board, marker placement, the problems list, selection and pin actions.
 *
 * Each suite sets up its own page through h.begin, so it can run alone or in
 * any order.
 */
export async function run(h) {
  const { page, url, shot, cardAction, rowAction, begin, idle, check, resetBoard, countHashPins } = h;

  await begin({ snap: false });

  /* 6 — coordinate-only link (no colour/note) */
  await page.goto(`${url}#pins=5600,700`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  const bare = await page.evaluate(() => ({
    title: document.getElementById('spotTitle').textContent,
    area: document.getElementById('spotArea').textContent,
    captionHidden: document.getElementById('spotCaption').hidden,
    tag: Boolean(document.querySelector('.pin__bubble svg')),
  }));
  check('bare coordinate → off-piste title', bare.title === 'Off-piste', bare.title);
  check('bare coordinate → area', bare.area === 'Comp Wall', bare.area);
  check('bare coordinate → no caption row', bare.captionHidden);
  check('bare coordinate → pin shows the tag icon', bare.tag, String(bare.tag));

  /* Region labels are the 16 climbing areas only, even near facility labels. */
  const facilityBoard =
    '466,3912,blue,1,Near+toilets;892,8466,green,2,Near+sofas;907,7134,purple,3,At+desk;492,9573,red,4,Near+circuits;1001,1339,wasp,5,Far+sofas';
  await page.goto(`${url}#pins=${facilityBoard}`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await page.click('#problemsBtn');
  await idle();
  const facilityAreas = await page.evaluate(() => ({
    areas: [...document.querySelectorAll('#problemList .problem__area')].map((el) => el.textContent),
  }));
  const curatedAreas = new Set([
    'Back Board',
    'Back Cave',
    'Back Slab',
    'Barrel',
    'Comp Wall',
    'Far Comp Slab',
    'Far Prow',
    'Front Slab',
    'Mother Board',
    'Near Comp Slab',
    'Near Prow',
    'Portal Room',
    'Rab Wall',
    'Room of Doom',
    'Skip',
    'Training',
  ]);
  check(
    'pin areas use the curated climbing regions and never facility labels',
    facilityAreas.areas.length === 5 && facilityAreas.areas.every((area) => curatedAreas.has(area)),
    JSON.stringify(facilityAreas),
  );

  /* 6b - a board of several pins */
  const board = ['5109,4714,murple,24,Nice+crimp', '3100,6200,green,,The+good+crimp', '7000,7000,wasp,7,Wasp+7'].join(
    ';',
  );
  await page.goto(`${url}#pins=${board}`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  const boardView = await page.evaluate(() => ({
    pins: document.querySelectorAll('.pin').length,
    selected: document.querySelectorAll('.pin.is-selected').length,
    title: document.getElementById('spotTitle').textContent,
    problems: !document.getElementById('problemsBtn').hidden,
    count: document.getElementById('pinPos').textContent,
    docTitle: document.title,
  }));
  check('board → three pins', boardView.pins === 3, String(boardView.pins));
  check('board → exactly one selected', boardView.selected === 1, String(boardView.selected));
  check('board → card shows the first pin', boardView.title === 'Murple 24', boardView.title);
  check('board → the pin counter counts them', boardView.problems && boardView.count === '1 / 3', boardView.count);
  check(
    'board → document title leads with the collection and counts pins',
    boardView.docTitle === 'Shared collection 3 - 3 pins - Works Pins',
    boardView.docTitle,
  );

  /* Stepping moves the selection: the new pin answers with a ring pulse and the
   card swaps its words in rather than snapping. */
  await page.click('#nextPin');
  await idle();
  const stepped = await page.evaluate(() => {
    const pin = document.querySelectorAll('.pin')[1];
    return {
      title: document.getElementById('spotTitle').textContent,
      count: document.getElementById('pinPos').textContent,
      selected: pin.classList.contains('is-selected'),
      pulsed: pin.classList.contains('is-pulsed'),
      ring: getComputedStyle(pin.querySelector('.pin__bubble')).animationName,
      names: getComputedStyle(document.querySelector('.card__names')).animationName,
      note: getComputedStyle(document.getElementById('spotCaption')).animationName,
    };
  });
  check(
    'stepping to the next pin pulses its ring and swaps the card',
    stepped.title === 'Green' &&
      stepped.count === '2 / 3' &&
      stepped.selected &&
      stepped.pulsed &&
      stepped.ring === 'pin-ring-pulse' &&
      stepped.names === 'card-swap' &&
      stepped.note === 'card-swap',
    JSON.stringify(stepped),
  );
  await page.click('#prevPin');
  await idle();

  /* The marker bubbles are placed around their pins: none may overlap another
   bubble or sit on a wall line. Wait for the fit animation to settle. */
  await page.waitForFunction(() => !document.getElementById('stage').classList.contains('is-animating'), {
    timeout: 4000,
  });
  await idle();
  const boardBubbles = await page.evaluate(() => {
    const pins = [...document.querySelectorAll('.pin')];
    const bubbles = pins.map((pin) => {
      const r = pin.querySelector('.pin__bubble').getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    });
    const dots = pins.map((pin) => {
      const r = pin.querySelector('.pin__dot').getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });

    let overlaps = 0;
    for (let i = 0; i < bubbles.length; i += 1) {
      for (let j = i + 1; j < bubbles.length; j += 1) {
        const a = bubbles[i];
        const b = bubbles[j];
        if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) overlaps += 1;
      }
    }

    /* A bubble must never sit over a pin's exact spot (its dot). */
    let dotsCovered = 0;
    for (const bubble of bubbles) {
      const cx = (bubble.left + bubble.right) / 2;
      const cy = (bubble.top + bubble.bottom) / 2;
      const radius = (bubble.right - bubble.left) / 2;
      for (const dot of dots) {
        if (Math.hypot(cx - dot.x, cy - dot.y) < radius) dotsCovered += 1;
      }
    }

    /* Re-read the wall centre lines (every <path> is a wall or outline). */
    const svg = document.querySelector('#plan svg');
    const box = svg.viewBox.baseVal;
    const root = svg.getCTM().inverse();
    const stage = document.getElementById('stage').getBoundingClientRect();
    const number = /-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?/g;
    const segs = [];
    for (const path of svg.querySelectorAll('path')) {
      const m = root.multiply(path.getCTM());
      const at = (x, y) => [
        (m.a * x + m.c * y + m.e - box.x) / box.width,
        (m.b * x + m.d * y + m.f - box.y) / box.height,
      ];
      let from = null;
      for (const [, cmd, args] of (path.getAttribute('d') || '').matchAll(/([MC])([^MC]*)/g)) {
        const n = (args.match(number) || []).map(Number);
        if (cmd === 'M') from = [n[0], n[1]];
        else if (from) {
          for (let k = 0; k + 5 < n.length; k += 6) {
            const to = [n[k + 4], n[k + 5]];
            segs.push([...at(from[0], from[1]), ...at(to[0], to[1])]);
            from = to;
          }
        }
      }
    }
    const hitsWall = (r) => {
      const cx = (r.left + r.right) / 2;
      const cy = (r.top + r.bottom) / 2;
      const radius = (r.right - r.left) / 2;
      const distance = (px, py, ax, ay, bx, by) => {
        const dx = bx - ax;
        const dy = by - ay;
        const len = dx * dx + dy * dy;
        const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
        return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      };
      return segs.some(
        ([ax, ay, bx, by]) =>
          distance(
            cx,
            cy,
            stage.left + ax * stage.width,
            stage.top + ay * stage.height,
            stage.left + bx * stage.width,
            stage.top + by * stage.height,
          ) <=
          radius + 1,
      );
    };

    return {
      bubbles: bubbles.length,
      overlaps,
      dotsCovered,
      onWall: bubbles.filter((bubble) => hitsWall(bubble)).length,
    };
  });
  check(
    'board → marker bubbles are placed without overlapping',
    boardBubbles.bubbles === 3 && boardBubbles.overlaps === 0,
    JSON.stringify(boardBubbles),
  );
  check('board → marker bubbles never cover a pin dot', boardBubbles.dotsCovered === 0, JSON.stringify(boardBubbles));
  check('board → marker bubbles keep clear of the walls', boardBubbles.onWall === 0, JSON.stringify(boardBubbles));

  /* Tidy shows only with full pins, and sits first in the rail so toggling it
   never shifts the other controls. */
  const railState = () =>
    page.evaluate(() => {
      const tools = document.querySelector('.map-tools');
      const tidy = document.getElementById('tidyBtn');
      const ids = ['pinSizeBtn', 'addBtn', 'labelsBtn', 'undoBtn', 'redoBtn', 'savedBtn'];
      return {
        tidyShown: !tidy.hidden,
        tidyFirst: tools.firstElementChild === tidy,
        positions: ids.map((id) => {
          const r = document.getElementById(id).getBoundingClientRect();
          return `${Math.round(r.right)},${Math.round(r.top)}`;
        }),
      };
    });
  const fullRail = await railState();
  check(
    'full pin mode offers Tidy as the rail’s first tool',
    fullRail.tidyShown && fullRail.tidyFirst,
    JSON.stringify(fullRail),
  );

  /* the board in dots mode (used by the README) */
  await page.click('#pinSizeBtn');
  await idle();
  const dotRail = await railState();
  check(
    'dots mode hides Tidy without moving the other rail tools',
    !dotRail.tidyShown && JSON.stringify(dotRail.positions) === JSON.stringify(fullRail.positions),
    JSON.stringify({ fullRail, dotRail }),
  );
  await shot('dots.png');
  await page.click('#pinSizeBtn');
  await idle();
  const tinyRail = await railState();
  check(
    'tiny mode hides Tidy without moving the other rail tools',
    !tinyRail.tidyShown && JSON.stringify(tinyRail.positions) === JSON.stringify(fullRail.positions),
    JSON.stringify({ fullRail, tinyRail }),
  );
  await page.click('#pinSizeBtn');
  await idle();
  const restoredRail = await railState();
  check(
    'full mode brings Tidy back in the same rail spot',
    restoredRail.tidyShown && JSON.stringify(restoredRail.positions) === JSON.stringify(fullRail.positions),
    JSON.stringify({ fullRail, restoredRail }),
  );

  await page.evaluate(() => document.activeElement?.blur());
  await shot('board.png');

  await page.click('#problemsBtn');
  await idle();
  const list = await page.evaluate(() => ({
    inCard: !document.getElementById('cardList').hidden && document.getElementById('cardDetails').hidden,
    modal: Boolean(document.getElementById('problems')),
    rows: document.querySelectorAll('.problem').length,
    selected: document.querySelectorAll('.problem.is-selected').length,
    first: document.querySelector('.problem__title').textContent,
    cardVisible: !document.getElementById('card').hidden,
    title: document.getElementById('spotTitle').textContent,
    collection: (() => {
      const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
      return store ? store.items.find((entry) => entry.id === store.current)?.name : '';
    })(),
    pressed: document.getElementById('problemsBtn').getAttribute('aria-pressed'),
    headVisible: !document.getElementById('cardHide').closest('.card__head').hidden,
    top: Math.round(document.getElementById('card').getBoundingClientRect().top),
  }));
  check(
    'the list replaces the card, not a modal',
    list.inCard && !list.modal && list.cardVisible,
    JSON.stringify(list),
  );
  check('problems list opens with every pin', list.rows === 3, String(list.rows));
  check('problems list marks the selection', list.selected === 1, String(list.selected));
  check('problems list labels the rows', list.first === 'Murple 24', list.first);
  check(
    'the pin counter opens the list under the collection name',
    Boolean(list.collection) &&
      list.title === list.collection &&
      list.title !== 'Problems' &&
      list.pressed === 'true' &&
      list.headVisible,
    JSON.stringify(list),
  );

  /* Pin-only actions drop out while the list is showing. */
  const listActions = await page.evaluate(() => ({
    menuHidden: document.getElementById('cardMenu').hidden,
    menuBtnHidden: document.getElementById('cardMenuBtn').hidden,
  }));
  check(
    'pin-only controls step aside in the list view',
    listActions.menuHidden && listActions.menuBtnHidden,
    JSON.stringify(listActions),
  );

  await shot('card-list.png');

  await page.evaluate(() => document.getElementById('problemsBtn').click());
  await idle();

  await page.evaluate(() => document.querySelectorAll('.problem')[2].querySelector('.problem__open').click());
  await idle();
  const jumped = await page.evaluate(() => ({
    title: document.getElementById('spotTitle').textContent,
    backToDetails: !document.getElementById('cardDetails').hidden && document.getElementById('cardList').hidden,
    pressed: document.getElementById('problemsBtn').getAttribute('aria-pressed'),
    pin: document.querySelector('.pin.is-selected .pin__num')?.textContent,
  }));
  check(
    'picking from the list selects that pin',
    jumped.title === 'Wasp 7' && jumped.pin === '7' && jumped.backToDetails && jumped.pressed === 'false',
    JSON.stringify(jumped),
  );

  /* The selected pin travels in the link, so a shared link opens on it. */
  const selectedHash = await page.evaluate(() => location.hash);
  check('selecting a pin puts it in the link', /[#&]sel=2\b/.test(selectedHash), selectedHash);

  await page.goto(`${url}${selectedHash}`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  const reopenedSelection = await page.evaluate(() => ({
    title: document.getElementById('spotTitle').textContent,
    selectedNumber: document.querySelector('.pin.is-selected .pin__num')?.textContent,
    card: !document.getElementById('card').hidden,
  }));
  check(
    'a link reopens on the selected pin',
    reopenedSelection.title === 'Wasp 7' && reopenedSelection.selectedNumber === '7' && reopenedSelection.card,
    JSON.stringify(reopenedSelection),
  );

  /* adding a fourth pin from the tools */
  await page.click('#addBtn');
  await idle();
  const tap = await page.evaluate(() => {
    const r = document.getElementById('viewport').getBoundingClientRect();
    return { x: r.left + r.width * 0.6, y: r.top + r.height * 0.3 };
  });
  await page.mouse.click(tap.x, tap.y);
  await page.waitForSelector('#composer[open]');
  await page.type('#caption', 'Blue 9');
  await page.click('#savePin');
  await idle();
  const added = await page.evaluate(() => ({
    pins: document.querySelectorAll('.pin').length,
    hash: location.hash,
    label: document.querySelector('.pin:last-child')?.getAttribute('aria-label') || '',
    selected: document.querySelectorAll('.pin.is-selected').length,
  }));
  const addedTuples = countHashPins(added.hash);
  check('add → a fourth pin appears', added.pins === 4, String(added.pins));
  check('add → the link carries four pins', addedTuples === 4, String(addedTuples));
  check(
    'add → the new pin appears without selecting it or moving the board',
    added.selected === 0 && /^Blue 9 pin at /.test(added.label),
    JSON.stringify(added),
  );

  /* removing a pin */
  await page.click('.pin:last-child');
  await idle();
  await cardAction(page, 'deleteBtn');
  const armedText = await page.evaluate(() => document.getElementById('deleteBtn').textContent);
  await cardAction(page, 'deleteBtn');
  await idle();
  const removed = await page.evaluate(() => ({
    pins: document.querySelectorAll('.pin').length,
    hash: location.hash,
    title: document.getElementById('spotTitle').textContent,
  }));
  const removedTuples = countHashPins(removed.hash);
  check('delete → asks first', armedText === 'Delete?', armedText);
  check(
    'delete → three pins remain',
    removed.pins === 3 && removedTuples === 3,
    JSON.stringify({ ...removed, tuples: removedTuples }),
  );
  check('delete → selection moves to a neighbour', Boolean(removed.title), removed.title);

  /* A second toast stacks under the first instead of wiping its Undo, and
     keyboard focus follows the Undo into the stacked copy. */
  await page.evaluate(() => {
    document.getElementById('toastAction').focus();
    document.getElementById('tidyBtn').click();
  });
  await idle();
  const stackedToasts = await page.evaluate(() => {
    const older = [...document.querySelectorAll('.toast--older')];
    const action = older[0]?.querySelector('.toast__action');
    return {
      active: document.getElementById('toastText').textContent,
      olderCount: older.length,
      olderText: older[0]?.querySelector('.toast__text').textContent || '',
      olderAction: action?.textContent || '',
      olderOn: older[0]?.classList.contains('is-on') || false,
      olderBelow: older[0]
        ? older[0].getBoundingClientRect().top > document.getElementById('toast').getBoundingClientRect().top
        : false,
      focusOnOlderAction: Boolean(action) && document.activeElement === action,
      focusOnActiveAction: document.activeElement === document.getElementById('toastAction'),
    };
  });
  check(
    'a new toast stacks under the current one and keeps its Undo reachable',
    stackedToasts.active === 'Markers tidied' &&
      stackedToasts.olderCount === 2 &&
      /Pin deleted/.test(stackedToasts.olderText) &&
      stackedToasts.olderAction === 'Undo' &&
      stackedToasts.olderOn &&
      stackedToasts.olderBelow &&
      stackedToasts.focusOnOlderAction &&
      !stackedToasts.focusOnActiveAction,
    JSON.stringify(stackedToasts),
  );
  await page.click('.toast--older .toast__action');
  await idle();
  const stackedUndone = await page.evaluate(() => ({
    pins: document.querySelectorAll('.pin').length,
    active: document.getElementById('toastText').textContent,
    older: document.querySelectorAll('.toast--older').length,
  }));
  check(
    'Undo on a stacked toast still restores the earlier action',
    stackedUndone.pins === 4 && /Undid delete/.test(stackedUndone.active) && stackedUndone.older === 2,
    JSON.stringify(stackedUndone),
  );
  /* Undo the undo so the rest of the suite starts from three pins again. */
  await page.click('#redoBtn');
  await idle();

  /* circuit summary chips filter the list and dim other pins */
  await resetBoard();
  const filterBoard = '#u=3xx,3my,o,First;3h0,3uw,p,Second&g=2e4,4s8,7,Green+one&o=1jk,2bc,,Off+one';
  await page.goto(`${url}${filterBoard}`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  await page.click('.pin');
  await idle();
  await page.click('#problemsBtn');
  await idle();
  const readFilter = () =>
    page.evaluate(() => {
      const active = document.querySelector('#circuitFilter .filter-chip[aria-pressed="true"]');
      const out = [...document.querySelectorAll('.pin.is-filtered-out')];
      return {
        shown: !document.getElementById('circuitFilter').hidden,
        chips: [...document.querySelectorAll('#circuitFilter .filter-chip')].map((chip) => ({
          filter: chip.dataset.filter,
          label: chip.textContent.trim(),
          pressed: chip.getAttribute('aria-pressed'),
        })),
        rows: [...document.querySelectorAll('#problemList .problem__title')].map((row) => row.textContent),
        matches: document.querySelectorAll('.pin.is-filter-match').length,
        out: out.length,
        active: active ? active.dataset.filter : '',
        dimOpacity: out.length ? getComputedStyle(out[0]).opacity : '',
        pinOpacity: [...document.querySelectorAll('.pin')].map((pin) => getComputedStyle(pin).opacity),
      };
    });
  const filtersInitial = await readFilter();
  check(
    'the problems list shows a circuit summary with counts of pins',
    filtersInitial.shown &&
      filtersInitial.chips.map((chip) => chip.label).join('|') === 'All 4|Murple 2|Green 1|Off-piste 1' &&
      filtersInitial.chips[0].pressed === 'true' &&
      filtersInitial.chips.slice(1).every((chip) => chip.pressed === 'false') &&
      filtersInitial.rows.join('|') === 'Murple 24|Murple 25|Green 7|Off-piste' &&
      filtersInitial.matches === 0 &&
      filtersInitial.out === 0,
    JSON.stringify(filtersInitial),
  );

  await page.click('#circuitFilter [data-filter="murple"]');
  await idle();
  const murpleFilter = await readFilter();
  check(
    'tapping a circuit chip filters the list and dims the other pins on the map',
    murpleFilter.active === 'murple' &&
      murpleFilter.chips.find((chip) => chip.filter === 'murple')?.pressed === 'true' &&
      murpleFilter.rows.join('|') === 'Murple 24|Murple 25' &&
      murpleFilter.matches === 2 &&
      murpleFilter.out === 2 &&
      Number(murpleFilter.dimOpacity) > 0 &&
      Number(murpleFilter.dimOpacity) < 1 &&
      murpleFilter.pinOpacity.filter((opacity) => Number(opacity) === 1).length === 2,
    JSON.stringify(murpleFilter),
  );

  await page.click('#circuitFilter [data-filter="green"]');
  await idle();
  const greenFilter = await readFilter();
  check(
    'another circuit chip replaces the active filter',
    greenFilter.active === 'green' &&
      greenFilter.rows.join('|') === 'Green 7' &&
      greenFilter.matches === 1 &&
      greenFilter.out === 3,
    JSON.stringify(greenFilter),
  );

  await page.click('#circuitFilter [data-filter=""]');
  await idle();
  const clearedFilter = await readFilter();
  check(
    'All clears the circuit filter and brings every pin back',
    clearedFilter.active === '' &&
      clearedFilter.chips[0].pressed === 'true' &&
      clearedFilter.rows.length === 4 &&
      clearedFilter.matches === 0 &&
      clearedFilter.out === 0 &&
      clearedFilter.pinOpacity.every((opacity) => Number(opacity) === 1),
    JSON.stringify(clearedFilter),
  );

  await page.click('#circuitFilter [data-filter="green"]');
  await idle();
  await page.click('#savedBtn');
  await page.waitForSelector('#collections[open]');
  await idle();
  await rowAction(page, '.collec.is-current', 'collec__share');
  await page.waitForSelector('#shareCard[open]');
  await idle();
  const carriedFilter = await page.evaluate(() => ({
    shown: !document.getElementById('shareCircuits').hidden,
    chips: [...document.querySelectorAll('#shareCircuitChips [data-share-circuit]')].map((button) => ({
      key: button.dataset.shareCircuit,
      pressed: button.getAttribute('aria-pressed'),
    })),
    includeAllHidden: document.getElementById('shareCircuitsAll').hidden,
  }));
  check(
    'an active problems-list filter pre-selects that circuit in Share',
    carriedFilter.shown &&
      carriedFilter.chips.map((chip) => chip.pressed).join('|') === 'false|true|false' &&
      !carriedFilter.includeAllHidden,
    JSON.stringify(carriedFilter),
  );
  await page.click('#shareCard [data-share-close]');
  await idle();

  /* 6c5 - personal notes are local-only, edited inline on the pin card. */
  await resetBoard();
  const personalHash = '#u=3xx,3my,o,Shared+first;3h1,3uw,p,Second';
  await page.goto(`${url}${personalHash}`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  const personalInitial = await page.evaluate(() => ({
    descriptionLabel: document.querySelector('#descriptionBlock .card__label')?.textContent,
    description: document.getElementById('spotCaption').textContent,
    heading: document.getElementById('personalNotesLabel').textContent,
    local: document.querySelector('.card__local').textContent,
    toggle: document.getElementById('personalNoteToggle').textContent,
    textHidden: document.getElementById('personalNoteText').hidden,
    inputHidden: document.getElementById('personalNoteInput').hidden,
    maxLength: document.getElementById('personalNoteInput').maxLength,
    hash: location.hash,
  }));
  check(
    'the pin card labels the shared description and local personal notes',
    personalInitial.descriptionLabel === 'Description' &&
      personalInitial.description === 'Shared first' &&
      personalInitial.heading === 'Personal notes' &&
      personalInitial.local === 'Local only' &&
      personalInitial.toggle === 'Add personal note' &&
      personalInitial.textHidden &&
      personalInitial.inputHidden &&
      personalInitial.maxLength === 1000 &&
      personalInitial.hash === personalHash,
    JSON.stringify(personalInitial),
  );

  await page.click('#personalNoteToggle');
  const personalEditing = await page.evaluate(() => ({
    focused: document.activeElement.id,
    inputHidden: document.getElementById('personalNoteInput').hidden,
    viewHidden: document.getElementById('personalNoteView').hidden,
    placeholder: document.getElementById('personalNoteInput').placeholder,
  }));
  check(
    'Add personal note opens the inline editor in place',
    personalEditing.focused === 'personalNoteInput' &&
      !personalEditing.inputHidden &&
      personalEditing.viewHidden &&
      personalEditing.placeholder === 'Beta, attempts, how it felt...',
    JSON.stringify(personalEditing),
  );

  const firstPersonal = 'Try the left heel first\nThen match right hand';
  await page.type('#personalNoteInput', firstPersonal);
  await page.waitForFunction(
    (expected) => {
      const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
      const entry = store?.items?.find((item) => item.id === store.current);
      return entry?.pins?.[0]?.personalNote === expected;
    },
    { timeout: 4000 },
    firstPersonal,
  );
  const personalAutosaved = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    const pin = store?.items?.find((item) => item.id === store.current)?.pins?.[0];
    return {
      personalNote: pin?.personalNote,
      caption: pin?.caption,
      hash: location.hash,
      undoDisabled: document.getElementById('undoBtn').disabled,
    };
  });
  check(
    'a personal note autosaves locally without changing the link or undo history',
    personalAutosaved.personalNote === firstPersonal &&
      personalAutosaved.caption === 'Shared first' &&
      personalAutosaved.hash === personalHash &&
      personalAutosaved.undoDisabled,
    JSON.stringify(personalAutosaved),
  );

  await page.evaluate(() => document.getElementById('personalNoteInput').blur());
  await page.waitForFunction(() => document.getElementById('personalNoteInput').hidden);
  const personalShown = await page.evaluate(() => ({
    text: document.getElementById('personalNoteText').textContent,
    textHidden: document.getElementById('personalNoteText').hidden,
    toggle: document.getElementById('personalNoteToggle').textContent,
  }));
  check(
    'leaving the field shows the personal note in the card',
    personalShown.text === firstPersonal && !personalShown.textHidden && personalShown.toggle === 'Edit note',
    JSON.stringify(personalShown),
  );

  await page.click('#personalNoteToggle');
  await page.evaluate(() => {
    const input = document.getElementById('personalNoteInput');
    input.value = 'Changed then cancelled';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.getElementById('personalNoteInput').hidden);
  const personalCancelled = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    const pin = store?.items?.find((item) => item.id === store.current)?.pins?.[0];
    return {
      text: document.getElementById('personalNoteText').textContent,
      stored: pin?.personalNote,
      focused: document.activeElement.id,
    };
  });
  check(
    'Escape cancels an inline edit and restores the saved personal note',
    personalCancelled.text === firstPersonal &&
      personalCancelled.stored === firstPersonal &&
      personalCancelled.focused === 'personalNoteToggle',
    JSON.stringify(personalCancelled),
  );

  await page.click('#problemsBtn');
  await page.waitForFunction(() => !document.getElementById('cardList').hidden);
  const personalList = await page.evaluate(() => {
    const first = document.querySelector('#problemList .problem:first-child');
    return {
      marks: document.querySelectorAll('#problemList .problem__note-mark').length,
      firstMarked: Boolean(first?.querySelector('.problem__note-mark')),
      sr: first?.querySelector('.visually-hidden')?.textContent || '',
    };
  });
  check(
    'the problems list marks only pins with a personal note',
    personalList.marks === 1 && personalList.firstMarked && personalList.sr === 'Has a personal note',
    JSON.stringify(personalList),
  );

  await page.click('#problemList .problem:first-child .problem__open');
  await idle();
  await cardAction(page, 'editBtn');
  await page.waitForSelector('#composer[open]');
  await idle();
  await page.click('#caption', { count: 3 });
  await page.type('#caption', 'Updated description');
  await page.click('#savePin');
  await idle();
  const personalAfterEdit = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    const pin = store?.items?.find((item) => item.id === store.current)?.pins?.[0];
    return {
      caption: pin?.caption,
      personalNote: pin?.personalNote,
      hash: location.hash,
    };
  });
  check(
    'editing the shared description keeps the personal note out of the link',
    personalAfterEdit.caption === 'Updated description' &&
      personalAfterEdit.personalNote === firstPersonal &&
      !personalAfterEdit.hash.includes('Try') &&
      !personalAfterEdit.hash.includes('heel'),
    JSON.stringify(personalAfterEdit),
  );

  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  const personalReloaded = await page.evaluate(() => ({
    description: document.getElementById('spotCaption').textContent,
    personal: document.getElementById('personalNoteText').textContent,
    toggle: document.getElementById('personalNoteToggle').textContent,
    collections: JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null')?.items?.length,
  }));
  check(
    'personal notes persist across a reload without duplicating the collection',
    personalReloaded.description === 'Updated description' &&
      personalReloaded.personal === firstPersonal &&
      personalReloaded.toggle === 'Edit note' &&
      personalReloaded.collections === 1,
    JSON.stringify(personalReloaded),
  );

  await page.click('#personalNoteToggle');
  await page.evaluate(() => {
    const input = document.getElementById('personalNoteInput');
    input.value = '   ';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.blur();
  });
  await page.waitForFunction(
    () =>
      document.getElementById('personalNoteInput').hidden &&
      document.getElementById('personalNoteToggle').textContent === 'Add personal note',
  );
  const personalCleared = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    const pin = store?.items?.find((item) => item.id === store.current)?.pins?.[0];
    return {
      hasNote: Boolean(pin && 'personalNote' in pin),
      textHidden: document.getElementById('personalNoteText').hidden,
      toggle: document.getElementById('personalNoteToggle').textContent,
    };
  });
  check(
    'clearing a personal note and leaving the field removes it',
    !personalCleared.hasNote && personalCleared.textHidden && personalCleared.toggle === 'Add personal note',
    JSON.stringify(personalCleared),
  );

  /* 6d - local done ticks: card button, problems list checkboxes, progress and
     Clear done. Ticks live on saved pins only, never in the link. */
  await resetBoard();
  const doneBoard = '#u=3xx,3my,o,First;3h1,3uw,p,Second&g=2e4,4s8,7,Green+one&o=1jk,2bc,,Off+one';
  await page.goto(`${url}${doneBoard}`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  const doneHash = await page.evaluate(() => location.hash);
  const doneReady = await page.evaluate(() => ({
    hidden: document.getElementById('pinDoneBtn').hidden,
    pressed: document.getElementById('pinDoneBtn').getAttribute('aria-pressed'),
    label: document.getElementById('pinDoneBtn').getAttribute('aria-label'),
    progressHidden: document.getElementById('problemProgress').hidden,
  }));
  check(
    'a selected pin offers its done tick in the card header',
    !doneReady.hidden &&
      doneReady.pressed === 'false' &&
      doneReady.label === 'Mark pin done' &&
      doneReady.progressHidden,
    JSON.stringify(doneReady),
  );

  await page.click('#pinDoneBtn');
  await idle();
  const cardDone = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    const pins = store?.items.find((entry) => entry.id === store.current)?.pins || [];
    const button = document.getElementById('pinDoneBtn');
    return {
      pressed: button.getAttribute('aria-pressed'),
      label: button.getAttribute('aria-label'),
      filled: getComputedStyle(button).backgroundColor !== 'rgba(0, 0, 0, 0)',
      stored: pins.map((pin) => Boolean(pin.done)),
      hash: location.hash,
      undoDisabled: document.getElementById('undoBtn').disabled,
    };
  });
  check(
    'ticking the card marks only that pin done, saves it and leaves the link alone',
    cardDone.pressed === 'true' &&
      cardDone.label === 'Mark pin not done' &&
      cardDone.filled &&
      cardDone.stored.join('|') === 'true|false|false|false' &&
      cardDone.hash === doneHash &&
      cardDone.undoDisabled,
    JSON.stringify(cardDone),
  );

  const mapDone = await page.evaluate(() => {
    const donePin = document.querySelector('.pin.is-done');
    const tick = donePin?.querySelector('.pin__tick');
    const bubble = donePin?.querySelector('.pin__bubble');
    const notDone = document.querySelector('.pin:not(.is-done)');
    const tickStyle = tick ? getComputedStyle(tick) : null;
    const strokes = tick ? [...tick.querySelectorAll('path')].map((path) => getComputedStyle(path).stroke) : [];
    return {
      donePins: document.querySelectorAll('.pin.is-done').length,
      tickInside: Boolean(tick && bubble?.contains(tick)),
      paths: tick ? tick.querySelectorAll('path').length : 0,
      strokes,
      width: tickStyle?.width || '',
      height: tickStyle?.height || '',
      shifted: donePin ? getComputedStyle(donePin.querySelector('.pin__num')).transform : '',
      otherTick: Boolean(notDone?.querySelector('.pin__tick')),
      label: donePin?.getAttribute('aria-label') || '',
    };
  });
  check(
    'a done pin shows the outlined tick inside its map bubble',
    mapDone.donePins === 1 &&
      mapDone.tickInside &&
      mapDone.paths === 2 &&
      mapDone.strokes.join('|') === 'rgb(20, 21, 23)|rgb(255, 255, 255)' &&
      mapDone.width === '16px' &&
      mapDone.height === '16px' &&
      mapDone.shifted !== 'none' &&
      !mapDone.otherTick &&
      / done\.$/.test(mapDone.label),
    JSON.stringify(mapDone),
  );

  await page.click('#problemsBtn');
  await idle();
  const doneList = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('#problemList .problem')].map((row) => ({
      title: row.querySelector('.problem__title').textContent,
      done: row.classList.contains('is-done'),
      checked: row.querySelector('.problem__check')?.getAttribute('aria-checked'),
      role: row.querySelector('.problem__check')?.getAttribute('role'),
      selected: row.classList.contains('is-selected'),
    }));
    return {
      rows,
      progressShown: getComputedStyle(document.getElementById('problemProgress')).display !== 'none',
      progressText: document.getElementById('problemDoneCount').textContent,
      doneButtonHidden: document.getElementById('pinDoneBtn').hidden,
    };
  });
  check(
    'the problems list ticks done pins and shows the done count',
    doneList.rows.length === 4 &&
      doneList.rows[0].done &&
      doneList.rows[0].checked === 'true' &&
      doneList.rows[0].role === 'checkbox' &&
      doneList.rows[0].selected &&
      doneList.rows.slice(1).every((row) => !row.done && row.checked === 'false') &&
      doneList.progressShown &&
      doneList.progressText === '1 done' &&
      doneList.doneButtonHidden,
    JSON.stringify(doneList),
  );

  await page.click('#problemList .problem:nth-child(2) .problem__check');
  await idle();
  const rowDone = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    const pins = store?.items.find((entry) => entry.id === store.current)?.pins || [];
    const rows = [...document.querySelectorAll('#problemList .problem')];
    return {
      listOpen: !document.getElementById('cardList').hidden && document.getElementById('cardDetails').hidden,
      stillSelected: rows.findIndex((row) => row.classList.contains('is-selected')),
      done: rows.map((row) => row.classList.contains('is-done')),
      checked: rows.map((row) => row.querySelector('.problem__check').getAttribute('aria-checked')),
      progressText: document.getElementById('problemDoneCount').textContent,
      stored: pins.map((pin) => Boolean(pin.done)),
      hash: location.hash,
    };
  });
  check(
    'the row tick toggles done without opening the pin and updates progress',
    rowDone.listOpen &&
      rowDone.stillSelected === 0 &&
      rowDone.done.join('|') === 'true|true|false|false' &&
      rowDone.checked.join('|') === 'true|true|false|false' &&
      rowDone.progressText === '2 done' &&
      rowDone.stored.join('|') === 'true|true|false|false' &&
      rowDone.hash === doneHash,
    JSON.stringify(rowDone),
  );

  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  await page.click('#problemsBtn');
  await idle();
  const doneReload = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    const rows = [...document.querySelectorAll('#problemList .problem')];
    return {
      collections: store?.items.length ?? 0,
      done: rows.map((row) => row.classList.contains('is-done')),
      progressText: document.getElementById('problemDoneCount').textContent,
      mapTicks: document.querySelectorAll('.pin.is-done .pin__tick').length,
    };
  });
  check(
    'done ticks persist across a reload without duplicating the collection',
    doneReload.collections === 1 &&
      doneReload.done.join('|') === 'true|true|false|false' &&
      doneReload.progressText === '2 done' &&
      doneReload.mapTicks === 2,
    JSON.stringify(doneReload),
  );

  await page.click('#problemList .problem:first-child .problem__open');
  await idle();
  await cardAction(page, 'editBtn');
  await page.waitForSelector('#composer[open]');
  await idle();
  await page.click('#caption', { count: 3 });
  await page.type('#caption', 'Edited after done');
  await page.click('#savePin');
  await idle();
  const editedDone = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    const pins = store?.items.find((entry) => entry.id === store.current)?.pins || [];
    return {
      caption: pins[0]?.caption,
      done: pins[0]?.done === true,
      others: pins.slice(1).map((pin) => Boolean(pin.done)),
      pressed: document.getElementById('pinDoneBtn').getAttribute('aria-pressed'),
    };
  });
  check(
    'editing a checked pin keeps its done tick',
    editedDone.caption === 'Edited after done' &&
      editedDone.done &&
      editedDone.others.join('|') === 'true|false|false' &&
      editedDone.pressed === 'true',
    JSON.stringify(editedDone),
  );

  const readDoneTicks = () =>
    page.evaluate(() => {
      const tick = document.querySelector('.pin.is-done .pin__tick');
      const doneBubble = document.querySelector('.pin.is-done .pin__bubble');
      const normalBubble = document.querySelector('.pin:not(.is-done) .pin__bubble');
      return {
        mode: document.getElementById('markers').className,
        count: document.querySelectorAll('.pin.is-done .pin__tick').length,
        width: tick ? getComputedStyle(tick).width : '',
        height: tick ? getComputedStyle(tick).height : '',
        doneWidth: doneBubble ? getComputedStyle(doneBubble).width : '',
        normalWidth: normalBubble ? getComputedStyle(normalBubble).width : '',
      };
    });

  await page.click('#pinSizeBtn');
  await idle();
  const dotTicks = await readDoneTicks();
  check(
    'done ticks stay inside the bubble in Dots mode',
    /markers--dots/.test(dotTicks.mode) &&
      dotTicks.count === 2 &&
      Math.abs(Number.parseFloat(dotTicks.width) - 10.4) < 0.2 &&
      dotTicks.width === dotTicks.height &&
      dotTicks.doneWidth === dotTicks.normalWidth,
    JSON.stringify(dotTicks),
  );

  await page.click('#pinSizeBtn');
  await idle();
  const tinyTicks = await readDoneTicks();
  check(
    'Tiny pins grow slightly for done and keep a smaller tick inside',
    /markers--tiny/.test(tinyTicks.mode) &&
      tinyTicks.count === 2 &&
      Math.abs(Number.parseFloat(tinyTicks.width) - 7.4) < 0.2 &&
      tinyTicks.width === tinyTicks.height &&
      Math.abs(Number.parseFloat(tinyTicks.doneWidth) - 24) < 0.2 &&
      Math.abs(Number.parseFloat(tinyTicks.normalWidth) - 19.2) < 0.2,
    JSON.stringify(tinyTicks),
  );
  await page.click('#pinSizeBtn');
  await idle();

  await page.click('#pinDoneBtn');
  await idle();
  await page.click('#pinDoneBtn');
  await idle();
  await page.click('#problemsBtn');
  await idle();
  const clearBeforeArm = await page.evaluate(() => {
    const clear = document.getElementById('clearDoneBtn');
    return { text: clear.textContent, armed: clear.classList.contains('is-armed') };
  });
  check(
    'Clear done starts unarmed',
    clearBeforeArm.text === 'Clear done' && !clearBeforeArm.armed,
    JSON.stringify(clearBeforeArm),
  );
  await page.click('#clearDoneBtn');
  await idle();
  const clearArmed = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    const pins = store?.items.find((entry) => entry.id === store.current)?.pins || [];
    const clear = document.getElementById('clearDoneBtn');
    const rows = [...document.querySelectorAll('#problemList .problem')];
    return {
      text: clear.textContent,
      armed: clear.classList.contains('is-armed'),
      done: rows.map((row) => row.classList.contains('is-done')),
      stored: pins.map((pin) => Boolean(pin.done)),
    };
  });
  check(
    'Clear done asks once and leaves the ticks until confirmed',
    clearArmed.text === 'Clear done?' &&
      clearArmed.armed &&
      clearArmed.done.join('|') === 'true|true|false|false' &&
      clearArmed.stored.join('|') === 'true|true|false|false',
    JSON.stringify(clearArmed),
  );
  await page.click('#clearDoneBtn');
  await idle();
  const clearedDone = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    const pins = store?.items.find((entry) => entry.id === store.current)?.pins || [];
    const rows = [...document.querySelectorAll('#problemList .problem')];
    return {
      listOpen: !document.getElementById('cardList').hidden,
      rows: rows.length,
      done: rows.map((row) => row.classList.contains('is-done')),
      checked: rows.map((row) => row.querySelector('.problem__check').getAttribute('aria-checked')),
      stored: pins.map((pin) => Boolean(pin.done)),
      progressShown: !document.getElementById('problemProgress').hidden,
      progressText: document.getElementById('problemDoneCount').textContent,
      clearHidden: document.getElementById('clearDoneBtn').hidden,
      clearText: document.getElementById('clearDoneBtn').textContent,
      clearArmed: document.getElementById('clearDoneBtn').classList.contains('is-armed'),
      pressed: document.getElementById('pinDoneBtn').getAttribute('aria-pressed'),
    };
  });
  check(
    'Clear done resets every tick in the problems list once confirmed',
    clearedDone.listOpen &&
      clearedDone.rows === 4 &&
      clearedDone.done.every((done) => !done) &&
      clearedDone.checked.every((checked) => checked === 'false') &&
      clearedDone.stored.every((done) => !done) &&
      clearedDone.progressShown &&
      clearedDone.progressText === '0 done' &&
      clearedDone.clearHidden &&
      clearedDone.clearText === 'Clear done' &&
      !clearedDone.clearArmed &&
      clearedDone.pressed === 'false',
    JSON.stringify(clearedDone),
  );

  /* 6e - sorting and hiding done in the problems list. Both compose with the
     circuit chips; rows keep their true pin index so opening and ticking still
     act on the right pin. Sort and hide-done are transient, like the circuit
     filter, and reset when a new collection or link loads. */
  await resetBoard();
  const sortBoard =
    '#u=3xx,3my,o,First;3h0,3uw,p,Second;1jk,2bc,,Murple+unnumbered&g=2e4,4s8,7,Green+one&b=1jk,2bc,9,Blue+nine&y=1jk,2bc,,Yellow+unnumbered&o=1jk,2bc,,Off+one';
  await page.goto(`${url}${sortBoard}`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  await page.click('#problemsBtn');
  await idle();
  const readProblemRows = () =>
    page.evaluate(() => {
      const rows = [...document.querySelectorAll('#problemList .problem')];
      const select = document.getElementById('problemSort');
      const hide = document.getElementById('hideDoneBtn');
      const clear = document.getElementById('clearDoneBtn');
      const empty = document.getElementById('problemEmpty');
      const activeFilter = document.querySelector('#circuitFilter .filter-chip[aria-pressed="true"]');
      return {
        titles: rows.map((row) => row.querySelector('.problem__title').textContent),
        done: rows.map((row) => row.classList.contains('is-done')),
        selected: rows
          .filter((row) => row.classList.contains('is-selected'))
          .map((row) => row.querySelector('.problem__title').textContent),
        toolsShown: !document.getElementById('problemTools').hidden,
        selectValue: select.value,
        options: [...select.options].map((option) => option.textContent),
        selectLabel: select.getAttribute('aria-label'),
        hideShown: hide.getBoundingClientRect().height > 0,
        hidePressed: hide.getAttribute('aria-pressed'),
        hideLabel: hide.getAttribute('aria-label'),
        progressShown: !document.getElementById('problemProgress').hidden,
        progressText: document.getElementById('problemDoneCount').textContent,
        clearShown: clear.getBoundingClientRect().height > 0 && !clear.hidden,
        emptyShown: !empty.hidden,
        emptyText: empty.textContent,
        activeFilter: activeFilter ? activeFilter.dataset.filter : '',
      };
    });
  const clickRowCheck = (title) =>
    page.evaluate((label) => {
      const row = [...document.querySelectorAll('#problemList .problem')].find(
        (item) => item.querySelector('.problem__title')?.textContent === label,
      );
      if (!row) return false;
      row.querySelector('.problem__check')?.click();
      return true;
    }, title);

  const sortInitial = await readProblemRows();
  check(
    'the problems list offers sorting and a Hide done toggle beside the done count',
    sortInitial.toolsShown &&
      sortInitial.selectValue === 'plan' &&
      sortInitial.options.join('|') === 'Plan order|Circuit, number|Recently added' &&
      sortInitial.selectLabel === 'Sort problems' &&
      sortInitial.hideShown &&
      sortInitial.hidePressed === 'false' &&
      sortInitial.hideLabel === 'Hide done problems' &&
      sortInitial.progressShown &&
      sortInitial.progressText === '0 done' &&
      !sortInitial.clearShown &&
      !sortInitial.emptyShown &&
      sortInitial.titles.join('|') === 'Murple 24|Murple 25|Murple|Green 7|Blue 9|Yellow|Off-piste',
    JSON.stringify(sortInitial),
  );

  await page.click('#hideDoneBtn');
  await idle();
  const hideWhileEmpty = await readProblemRows();
  check(
    'Hide done stays reachable and toggles even when nothing is done',
    hideWhileEmpty.hidePressed === 'true' &&
      hideWhileEmpty.titles.length === 7 &&
      !hideWhileEmpty.emptyShown &&
      hideWhileEmpty.progressText === '0 done',
    JSON.stringify(hideWhileEmpty),
  );
  await page.click('#hideDoneBtn');
  await idle();

  await clickRowCheck('Green 7');
  await idle();
  await clickRowCheck('Murple 25');
  await idle();
  const ticked = await readProblemRows();
  check(
    'two pins are ticked done before sorting',
    ticked.progressText === '2 done' &&
      ticked.clearShown &&
      ticked.done.join('|') === 'false|true|false|true|false|false|false',
    JSON.stringify(ticked),
  );

  await page.select('#problemSort', 'circuit');
  await idle();
  const circuitSorted = await readProblemRows();
  check(
    'Circuit then number orders by COLOURS, number and unnumbered last',
    circuitSorted.selectValue === 'circuit' &&
      circuitSorted.titles.join('|') === 'Blue 9|Green 7|Murple 24|Murple 25|Murple|Yellow|Off-piste' &&
      circuitSorted.selected.join('|') === 'Murple 24' &&
      circuitSorted.done.join('|') === 'false|true|false|true|false|false|false',
    JSON.stringify(circuitSorted),
  );

  await clickRowCheck('Blue 9');
  await idle();
  const toggledInOrder = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem('pinboard.collections.v1') || 'null');
    const pins = store?.items.find((entry) => entry.id === store.current)?.pins || [];
    const rows = [...document.querySelectorAll('#problemList .problem')];
    return {
      done: pins.map((pin) => Boolean(pin.done)),
      rows: rows.map((row) => ({
        title: row.querySelector('.problem__title').textContent,
        done: row.classList.contains('is-done'),
        selected: row.classList.contains('is-selected'),
      })),
      progressText: document.getElementById('problemDoneCount').textContent,
    };
  });
  check(
    'ticking a reordered row updates the right pin without changing selection',
    toggledInOrder.done.join('|') === 'false|true|false|true|true|false|false' &&
      toggledInOrder.rows[0].title === 'Blue 9' &&
      toggledInOrder.rows[0].done &&
      toggledInOrder.rows
        .filter((row) => row.selected)
        .map((row) => row.title)
        .join('|') === 'Murple 24' &&
      toggledInOrder.progressText === '3 done',
    JSON.stringify(toggledInOrder),
  );

  await page.click('#circuitFilter [data-filter="murple"]');
  await idle();
  await page.click('#hideDoneBtn');
  await idle();
  const murpleHidden = await readProblemRows();
  check(
    'circuit filter, Hide done and circuit sort compose',
    murpleHidden.activeFilter === 'murple' &&
      murpleHidden.hidePressed === 'true' &&
      murpleHidden.selectValue === 'circuit' &&
      murpleHidden.titles.join('|') === 'Murple 24|Murple' &&
      murpleHidden.progressText === '3 done' &&
      murpleHidden.clearShown,
    JSON.stringify(murpleHidden),
  );

  await page.select('#problemSort', 'recent');
  await idle();
  const recentFiltered = await readProblemRows();
  check(
    'Recently added reverses plan order within the active filter and Hide done',
    recentFiltered.selectValue === 'recent' &&
      recentFiltered.titles.join('|') === 'Murple|Murple 24' &&
      recentFiltered.activeFilter === 'murple' &&
      recentFiltered.hidePressed === 'true',
    JSON.stringify(recentFiltered),
  );

  await page.click('#problemList .problem:first-child .problem__open');
  await idle();
  const openedReordered = await page.evaluate(() => ({
    listHidden: document.getElementById('cardList').hidden,
    title: document.getElementById('spotTitle').textContent,
    selectedPin: document.querySelector('.pin.is-selected')?.getAttribute('aria-label') || '',
    hash: location.hash,
  }));
  check(
    'opening a reordered, filtered row selects its true pin index',
    openedReordered.listHidden &&
      openedReordered.title === 'Murple' &&
      /^Murple pin at /.test(openedReordered.selectedPin) &&
      /[#&]sel=2\b/.test(openedReordered.hash),
    JSON.stringify(openedReordered),
  );

  await page.click('#problemsBtn');
  await idle();
  const reopenedReordered = await readProblemRows();
  check(
    'the selection highlight follows the true index after reopening the list',
    reopenedReordered.selected.join('|') === 'Murple' &&
      reopenedReordered.titles.join('|') === 'Murple|Murple 24' &&
      reopenedReordered.selectValue === 'recent' &&
      reopenedReordered.hidePressed === 'true' &&
      reopenedReordered.activeFilter === 'murple',
    JSON.stringify(reopenedReordered),
  );

  /* Hiding the remaining not-yet-done rows leaves the list empty but keeps the
     progress, Clear done and Hide done controls usable. */
  await clickRowCheck('Murple 24');
  await idle();
  await clickRowCheck('Murple');
  await idle();
  const allHidden = await readProblemRows();
  check(
    'hiding every row shows an empty state while keeping Clear done available',
    allHidden.titles.length === 0 &&
      allHidden.emptyShown &&
      /turn off hide done/i.test(allHidden.emptyText) &&
      /in this circuit/i.test(allHidden.emptyText) &&
      allHidden.progressText === '5 done' &&
      allHidden.clearShown &&
      allHidden.hideShown &&
      allHidden.hidePressed === 'true',
    JSON.stringify(allHidden),
  );

  await page.click('#clearDoneBtn');
  await idle();
  const armedWhileHidden = await readProblemRows();
  check(
    'Clear done arms from the empty filtered list without clearing yet',
    armedWhileHidden.progressText === '5 done' && armedWhileHidden.clearShown && armedWhileHidden.titles.length === 0,
    JSON.stringify(armedWhileHidden),
  );
  await page.click('#clearDoneBtn');
  await idle();
  const clearedWhileHidden = await readProblemRows();
  check(
    'Clear done works from the empty filtered list and brings rows back',
    clearedWhileHidden.titles.join('|') === 'Murple|Murple 25|Murple 24' &&
      clearedWhileHidden.done.every((done) => !done) &&
      clearedWhileHidden.progressText === '0 done' &&
      !clearedWhileHidden.clearShown &&
      !clearedWhileHidden.emptyShown &&
      clearedWhileHidden.selected.join('|') === 'Murple',
    JSON.stringify(clearedWhileHidden),
  );

  /* A new link resets sort and Hide done alongside the circuit filter. */
  await page.select('#problemSort', 'circuit');
  await idle();
  const beforeLink = await readProblemRows();
  check(
    'sort, Hide done and the circuit filter are all active before loading a link',
    beforeLink.selectValue === 'circuit' && beforeLink.hidePressed === 'true' && beforeLink.activeFilter === 'murple',
    JSON.stringify(beforeLink),
  );
  await page.evaluate(() => {
    location.hash = '#g=2e4,4s8,7,Other;3h0,3uw,8,Other+two';
  });
  await page.waitForFunction(() => document.querySelectorAll('.pin').length === 2);
  await idle();
  await page.click('#problemsBtn');
  await idle();
  const linkReset = await readProblemRows();
  check(
    'loading another link resets sort, Hide done and the circuit filter',
    linkReset.selectValue === 'plan' &&
      linkReset.hidePressed === 'false' &&
      linkReset.activeFilter === '' &&
      linkReset.titles.join('|') === 'Green 7|Green 8' &&
      linkReset.progressText === '0 done' &&
      !linkReset.emptyShown,
    JSON.stringify(linkReset),
  );

  /* Toast countdowns pause while hovered or keyboard focus is inside them. */
  await resetBoard();
  await page.goto(`${url}#u=3xx,3my,o,One&g=2e4,4s8,7,Two`, { waitUntil: 'load' });
  await page.waitForSelector('.pin');
  await idle();
  await page.evaluate(() => {
    const clock = { now: 100000, timers: new Map(), seq: 0 };
    window.__toastClock = clock;
    window.__toastClockReal = { setTimeout: window.setTimeout, clearTimeout: window.clearTimeout, now: Date.now };
    Date.now = () => clock.now;
    window.setTimeout = (fn, ms = 0) => {
      clock.seq += 1;
      clock.timers.set(clock.seq, { fn, at: clock.now + Math.max(0, ms) });
      return clock.seq;
    };
    window.clearTimeout = (id) => {
      clock.timers.delete(id);
    };
    window.__advanceToastClock = (ms) => {
      const target = clock.now + ms;
      for (let guard = 0; guard < 1000; guard += 1) {
        let nextId = 0;
        let next = null;
        for (const [id, timer] of clock.timers) {
          if (timer.at > target) continue;
          if (!next || timer.at < next.at) {
            next = timer;
            nextId = id;
          }
        }
        if (!next) break;
        clock.now = next.at;
        clock.timers.delete(nextId);
        next.fn();
      }
      clock.now = target;
    };
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 0, clientY: 0, pointerType: 'mouse' }));
    document.getElementById('cardMenuBtn').click();
    document.getElementById('deleteBtn').click();
    document.getElementById('deleteBtn').click();
  });
  const hoverStart = await page.evaluate(() => {
    const toast = document.getElementById('toast');
    const rect = toast.getBoundingClientRect();
    const state = {
      on: toast.classList.contains('is-on'),
      text: document.getElementById('toastText').textContent,
    };
    window.dispatchEvent(
      new PointerEvent('pointermove', {
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
        pointerType: 'mouse',
      }),
    );
    window.__advanceToastClock(10000);
    return { ...state, stillOn: toast.classList.contains('is-on') };
  });
  const hoverAway = await page.evaluate(() => {
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 0, clientY: 0, pointerType: 'mouse' }));
    window.__advanceToastClock(1000);
    return document.getElementById('toast').classList.contains('is-on');
  });
  const hoverGone = await page.evaluate(() => {
    window.__advanceToastClock(10000);
    return document.getElementById('toast').classList.contains('is-on');
  });
  check(
    'hovering a toast pauses its countdown and leaving resumes the time left',
    hoverStart.on && /Pin deleted/.test(hoverStart.text) && hoverStart.stillOn && hoverAway && !hoverGone,
    JSON.stringify({ hoverStart, hoverAway, hoverGone }),
  );

  await page.evaluate(() => document.getElementById('undoBtn').click());
  await page.evaluate(() => window.__advanceToastClock(10000));
  await page.evaluate(() => {
    document.getElementById('cardMenuBtn').click();
    document.getElementById('deleteBtn').click();
    document.getElementById('deleteBtn').click();
  });
  const focusHeld = await page.evaluate(async () => {
    const button = document.getElementById('toastAction');
    button.focus();
    await Promise.resolve();
    window.__advanceToastClock(10000);
    return {
      focused: document.activeElement === button,
      on: document.getElementById('toast').classList.contains('is-on'),
    };
  });
  const focusGone = await page.evaluate(async () => {
    document.getElementById('toastAction').blur();
    await Promise.resolve();
    window.__advanceToastClock(10000);
    return document.getElementById('toast').classList.contains('is-on');
  });
  check(
    'keyboard focus inside a toast pauses its countdown until focus leaves',
    focusHeld.focused && focusHeld.on && !focusGone,
    JSON.stringify({ focusHeld, focusGone }),
  );
  await page.evaluate(() => {
    Date.now = window.__toastClockReal.now;
    window.setTimeout = window.__toastClockReal.setTimeout;
    window.clearTimeout = window.__toastClockReal.clearTimeout;
    delete window.__toastClock;
    delete window.__toastClockReal;
    delete window.__advanceToastClock;
  });
}
