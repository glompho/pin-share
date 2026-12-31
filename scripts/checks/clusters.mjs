/**
 * Screen-space pin clusters: pill contents, selection/filter interactions,
 * zoom-to-expand, fallback chooser and truncation.
 */
export async function run(h) {
  const { page, url, resetBoard, begin, idle, check } = h;

  await begin({ snap: false });

  /** @param {{ x: number, y: number, colour?: string, number?: string, note?: string }[]} pins @param {number|null} [selected] */
  const openPins = async (pins, selected = null) => {
    const legacy = pins
      .map((pin) => `${pin.x},${pin.y},${pin.colour || ''},${pin.number || ''},${pin.note || ''}`)
      .join(';');
    await resetBoard();
    await page.goto('about:blank');
    await page.goto(`${url}#pins=${legacy}${selected === null ? '' : `&sel=${selected}`}`, { waitUntil: 'load' });
    await page.waitForSelector('.pin');
    await idle();
    if (selected === null) {
      const point = await page.evaluate(() => {
        const viewport = document.getElementById('viewport').getBoundingClientRect();
        const stage = document.getElementById('stage').getBoundingClientRect();
        const left = Math.max(viewport.left, stage.left);
        const top = Math.max(viewport.top, stage.top);
        const right = Math.min(viewport.right, stage.right);
        const bottom = Math.min(viewport.bottom, stage.bottom);
        return { x: left + Math.max(20, (right - left) * 0.1), y: top + Math.max(20, (bottom - top) * 0.1) };
      });
      await page.mouse.click(point.x, point.y);
      await idle();
    }
  };

  const clusteredPins = [
    { x: 5100, y: 4714, colour: 'green', number: '1', note: 'One' },
    { x: 5120, y: 4720, colour: 'green', number: '2' },
    { x: 5140, y: 4726, colour: 'green', number: '3' },
    { x: 5160, y: 4732, colour: 'green', number: '5' },
    { x: 5180, y: 4738, colour: 'green', number: '8' },
    { x: 5200, y: 4744, colour: 'green', note: 'Tag' },
    { x: 5300, y: 4714, colour: 'red', number: '10', note: 'Red' },
    { x: 5400, y: 4714, note: 'Off' },
    { x: 8500, y: 8500, colour: 'purple', number: '20', note: 'Far' },
  ];

  /* 1 - pill contents and hidden individual pins */
  await openPins(clusteredPins);
  const pill = await page.evaluate(() => {
    const clusters = [...document.querySelectorAll('.cluster')];
    const cluster = clusters[0];
    const wrap = cluster?.closest('.cluster-wrap');
    const rect = cluster?.getBoundingClientRect();
    return {
      clusters: clusters.length,
      label: cluster?.getAttribute('aria-label') || '',
      title: cluster?.getAttribute('title') || '',
      height: rect ? Math.round(rect.height) : 0,
      groups: cluster?.querySelectorAll('.cluster__group').length || 0,
      dots: cluster?.querySelectorAll('.cluster__dot').length || 0,
      tokens: [...(cluster?.querySelectorAll('.cluster__token--range, .cluster__token--number') || [])].map(
        (token) => token.textContent,
      ),
      tags: cluster?.querySelectorAll('.cluster__token--tag').length || 0,
      more: cluster?.querySelector('.cluster__more')?.hidden
        ? ''
        : cluster?.querySelector('.cluster__more')?.textContent,
      hidden: document.querySelectorAll('.pin[hidden]').length,
      clustered: document.querySelectorAll('.pin.is-clustered').length,
      visible: [...document.querySelectorAll('.pin:not([hidden])')].map((pin) => pin.getAttribute('aria-label')),
      allPins: document.querySelectorAll('.pin').length,
      wrap: Boolean(wrap),
      spots: wrap?.querySelectorAll('.cluster__spot').length || 0,
      leaders: wrap?.querySelectorAll('.cluster__leader').length || 0,
      left: cluster?.style.left || '',
      top: cluster?.style.top || '',
      spotsAriaHidden: wrap?.querySelector('.cluster__leaders')?.getAttribute('aria-hidden') || '',
    };
  });
  check(
    'nearby pins collapse into one 44px cluster pill with circuit groups and compressed numbers',
    pill.clusters === 1 &&
      pill.height === 44 &&
      pill.groups === 3 &&
      pill.dots === 3 &&
      pill.tokens.join('|') === '1–3|5|8|10' &&
      pill.tags === 2 &&
      pill.more === '' &&
      pill.hidden === 8 &&
      pill.clustered === 8 &&
      pill.allPins === 9 &&
      pill.visible.every((label) => /^Purple 20 pin at /.test(label)) &&
      pill.wrap &&
      pill.spotsAriaHidden === 'true' &&
      pill.spots === 8 &&
      pill.leaders === 8 &&
      pill.left.endsWith('px') &&
      pill.top.endsWith('px'),
    JSON.stringify(pill),
  );
  check(
    'the cluster pill carries the full spoken contents',
    pill.label ===
      '8 pins here: Green 1 to 3, 5, 8, 1 unnumbered; Red 10; Off-piste 1 unnumbered. Zoom in to separate.' &&
      pill.title === 'Zoom in to separate pins',
    pill.label,
  );

  /* 2 - selecting a pin breaks it out of the cluster */
  await openPins(clusteredPins, 0);
  const selected = await page.evaluate(() => ({
    clusters: document.querySelectorAll('.cluster').length,
    label: document.querySelector('.cluster')?.getAttribute('aria-label') || '',
    hidden: document.querySelectorAll('.pin[hidden]').length,
    selectedVisible: Boolean(document.querySelector('.pin.is-selected:not([hidden])')),
    visibleCount: document.querySelectorAll('.pin:not([hidden])').length,
  }));
  check(
    'the selected pin stays visible on its own and the cluster lists the rest',
    selected.clusters === 1 &&
      selected.hidden === 7 &&
      selected.selectedVisible &&
      selected.visibleCount === 2 &&
      selected.label.startsWith('7 pins here: Green 2, 3, 5, 8, 1 unnumbered;'),
    JSON.stringify(selected),
  );

  /* 3 - display modes: separate and tiny show every pin, dots clusters */
  await openPins(clusteredPins);
  const modeState = () =>
    page.evaluate(() => ({
      mode: document.getElementById('pinSizeBtn').dataset.mode,
      label: document.getElementById('pinSizeBtn').textContent.trim(),
      clusters: document.querySelectorAll('.cluster').length,
      hidden: document.querySelectorAll('.pin[hidden]').length,
      dots: document.getElementById('markers').classList.contains('markers--dots'),
      tiny: document.getElementById('markers').classList.contains('markers--tiny'),
      spots: document.querySelectorAll('.cluster__spot').length,
      leaders: document.querySelectorAll('.cluster__leader').length,
    }));
  const initialMode = await modeState();
  await page.click('#pinSizeBtn');
  await idle();
  const separateMode = await modeState();
  await page.click('#pinSizeBtn');
  await idle();
  const dotMode = await modeState();
  await page.click('#pinSizeBtn');
  await idle();
  const tinyMode = await modeState();
  await page.click('#pinSizeBtn');
  await idle();
  const backMode = await modeState();
  check(
    'the cycle runs full clusters, separate pins, dots clusters, tiny pins',
    initialMode.mode === 'pin' &&
      initialMode.label === 'Full pins' &&
      initialMode.clusters === 1 &&
      initialMode.spots === 8 &&
      initialMode.leaders === 8 &&
      separateMode.mode === 'separate' &&
      separateMode.label === 'Separate pins' &&
      separateMode.clusters === 0 &&
      separateMode.hidden === 0 &&
      separateMode.spots === 0 &&
      !separateMode.dots &&
      dotMode.mode === 'dot' &&
      dotMode.label === 'Dots' &&
      dotMode.dots &&
      dotMode.clusters === 1 &&
      dotMode.hidden === 8 &&
      dotMode.spots === 0 &&
      dotMode.leaders === 0 &&
      tinyMode.mode === 'tiny' &&
      tinyMode.label === 'Tiny pins' &&
      tinyMode.tiny &&
      tinyMode.clusters === 0 &&
      tinyMode.hidden === 0 &&
      tinyMode.spots === 0 &&
      backMode.mode === 'pin' &&
      backMode.clusters === 1 &&
      backMode.spots === 8 &&
      backMode.leaders === 8,
    JSON.stringify({ initialMode, separateMode, dotMode, tinyMode, backMode }),
  );

  /* 4 - an active circuit filter dims non-matching groups or the whole pill */
  await openPins(clusteredPins, 8);
  await page.click('#problemsBtn');
  await idle();
  await page.click('.filter-chip[data-filter="purple"]');
  await idle();
  const filteredOut = await page.evaluate(() => ({
    clusters: document.querySelectorAll('.cluster').length,
    dim: document.querySelector('.cluster')?.classList.contains('is-filtered-out'),
    groupsDim: document.querySelectorAll('.cluster__group.is-filtered-out').length,
  }));
  check(
    'a cluster with no matching circuit dims as a whole',
    filteredOut.clusters === 1 && filteredOut.dim && filteredOut.groupsDim === 0,
    JSON.stringify(filteredOut),
  );
  await page.click('.filter-chip[data-filter="green"]');
  await idle();
  const filteredMixed = await page.evaluate(() => {
    const cluster = document.querySelector('.cluster');
    return {
      dim: cluster?.classList.contains('is-filtered-out'),
      groups: [...(cluster?.querySelectorAll('.cluster__group') || [])].map((group) =>
        group.classList.contains('is-filtered-out'),
      ),
    };
  });
  check(
    'a mixed cluster dims only its non-matching circuit groups',
    filteredMixed.dim === false && filteredMixed.groups.join('|') === 'false|true|true',
    JSON.stringify(filteredMixed),
  );

  /* 5 - zoom to expand splits a reasonably separated cluster */
  await openPins([
    { x: 5000, y: 4714, colour: 'green', number: '1' },
    { x: 5300, y: 4714, colour: 'green', number: '2' },
  ]);
  const beforeZoom = await page.evaluate(() => ({
    transform: document.getElementById('stage').style.transform,
    clusters: document.querySelectorAll('.cluster').length,
  }));
  await page.click('.cluster');
  await idle();
  const afterZoom = await page.evaluate(() => ({
    transform: document.getElementById('stage').style.transform,
    clusters: document.querySelectorAll('.cluster').length,
    hidden: document.querySelectorAll('.pin[hidden]').length,
    visible: document.querySelectorAll('.pin:not([hidden])').length,
  }));
  check(
    'tapping a cluster zooms in until its pins separate',
    beforeZoom.clusters === 1 &&
      afterZoom.clusters === 0 &&
      afterZoom.hidden === 0 &&
      afterZoom.visible === 2 &&
      afterZoom.transform !== beforeZoom.transform,
    JSON.stringify({ beforeZoom, afterZoom }),
  );

  /* 6 - pins that cannot separate even at max zoom open the chooser */
  await openPins([
    { x: 5000, y: 4714, colour: 'green', number: '1', note: 'First' },
    { x: 5005, y: 4714, colour: 'green', number: '2', note: 'Second' },
  ]);
  await page.click('.cluster');
  await page.waitForSelector('#clusterChooser:not([hidden])', { timeout: 2000 });
  await idle();
  const chooser = await page.evaluate(() => ({
    title: document.getElementById('clusterChooserTitle').textContent,
    rows: [...document.querySelectorAll('#clusterChooser .cluster-choice')].map((row) => row.textContent.trim()),
    focused: document.activeElement?.id,
    clusterStill: document.querySelectorAll('.cluster').length,
  }));
  check(
    'a cluster that still collides at max zoom opens the chooser list in pill order',
    chooser.title === '2 pins here' &&
      chooser.rows.length === 2 &&
      chooser.rows[0].startsWith('Green 1') &&
      chooser.rows[1].startsWith('Green 2') &&
      chooser.focused === 'clusterChooser' &&
      chooser.clusterStill === 1,
    JSON.stringify(chooser),
  );
  await page.click('#clusterChooser li:nth-child(2) .cluster-choice');
  await idle();
  const chosen = await page.evaluate(() => ({
    chooserHidden: document.getElementById('clusterChooser').hidden,
    cardHidden: document.getElementById('card').hidden,
    title: document.getElementById('spotTitle').textContent,
    selectedVisible: Boolean(document.querySelector('.pin.is-selected:not([hidden])')),
    clusters: document.querySelectorAll('.cluster').length,
  }));
  check(
    'choosing a row selects that pin, shows its card and breaks it out of the cluster',
    chosen.chooserHidden &&
      !chosen.cardHidden &&
      chosen.title === 'Green 2' &&
      chosen.selectedVisible &&
      chosen.clusters === 0,
    JSON.stringify(chosen),
  );

  /* 7 - Escape closes the chooser and returns focus to the plan */
  await openPins([
    { x: 5000, y: 4714, colour: 'green', number: '1' },
    { x: 5005, y: 4714, colour: 'green', number: '2' },
  ]);
  await page.click('.cluster');
  await page.waitForSelector('#clusterChooser:not([hidden])', { timeout: 2000 });
  await page.keyboard.press('Escape');
  await idle();
  const escaped = await page.evaluate(() => ({
    hidden: document.getElementById('clusterChooser').hidden,
    focus: document.activeElement?.id,
  }));
  check(
    'Escape closes the chooser and returns focus to the plan',
    escaped.hidden && escaped.focus === 'viewport',
    JSON.stringify(escaped),
  );

  /* 8 - a long pill truncates with +N and keeps the full label */
  const many = Array.from({ length: 16 }, (_, index) => ({
    x: 5000 + index * 4,
    y: 4714,
    colour: 'green',
    number: String(index * 2 + 1),
  }));
  await openPins(many);
  const truncated = await page.evaluate(() => {
    const cluster = document.querySelector('.cluster');
    const tail = cluster?.querySelector('.cluster__more');
    const tokens = [...(cluster?.querySelectorAll('.cluster__token--number') || [])];
    return {
      tokens: tokens.length,
      hiddenTokens: tokens.filter((token) => token.hidden).length,
      tail: tail?.hidden ? '' : tail?.textContent || '',
      label: cluster?.getAttribute('aria-label') || '',
      groupsHidden: [...(cluster?.querySelectorAll('.cluster__group') || [])].filter((group) => group.hidden).length,
      width: cluster ? cluster.offsetWidth : 0,
    };
  });
  const tailCount = Number(truncated.tail.replace(/^\+/, ''));
  check(
    'a long cluster pill truncates to +N while its aria label keeps every number',
    truncated.tokens === 16 &&
      truncated.hiddenTokens > 0 &&
      truncated.tail.startsWith('+') &&
      tailCount === truncated.hiddenTokens &&
      truncated.width <= 220 &&
      truncated.label.startsWith('16 pins here:') &&
      truncated.label.includes('31') &&
      truncated.label.endsWith('Zoom in to separate.'),
    JSON.stringify(truncated),
  );

  await resetBoard();
}
