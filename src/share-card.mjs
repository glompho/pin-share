// @ts-check
/**
 * Per-collection share card: link and poster previews, PNG/SVG export, print,
 * QR download and native sharing.
 *
 * @typedef {import('./types.js').Collection} Collection
 * @typedef {import('./types.js').Pin} Pin
 */
import { boardHash, linkIsLong, linkLengthNotice } from './board.mjs';
import { t } from './copy.mjs';
import { areaLabelAt, baseUrl, circuitGroups, circuitKey, els, state } from './core.mjs';
import { rememberDialogOpener, restoreDialogFocus } from './dialog-focus.mjs';
import { copyText, downloadBlob, toast } from './feedback.mjs';
import { posterFileName } from './poster.mjs';
import { exportPoster, posterPreview, printPoster } from './poster-ui.mjs';
import { qrSvg } from './qr.mjs';

/** @type {Collection | null} */
let shareEntry = null;

let shareBusy = false;

/** @type {'png'|'svg'|'link'} */
let shareFormat = 'png';

let shareWithNotes = true;

/** @type {Map<boolean, import('./poster-ui.mjs').PosterPreview>} */
const sharePreviews = new Map();

/** @type {Set<string>} */
let shareCircuits = new Set();

/**
 * Per-collection share setup remembered while this page stays open.
 * @type {Map<string, { format: 'png'|'svg'|'link', withNotes: boolean, circuits: Set<string> }>}
 */
const shareMemory = new Map();

/** @param {boolean} on */
function setShareCardBusy(on) {
  shareBusy = on;
  els.shareCard.setAttribute('aria-busy', String(on));
  els.shareGoBtn.disabled = on;
  els.shareCopyBtn.disabled = on;
  els.sharePrintBtn.disabled = on;
  els.shareLinkQr.disabled = on;
  els.shareCircuitsAll.disabled = on;
  for (const button of els.shareCard.querySelectorAll('[data-share-tab], [data-share-notes], [data-share-circuit]')) {
    if (button instanceof HTMLButtonElement) button.disabled = on;
  }
}

function clearSharePreviews() {
  for (const preview of sharePreviews.values()) URL.revokeObjectURL(preview.url);
  sharePreviews.clear();
  els.sharePreviewImg.removeAttribute('src');
}

/**
 * Remember the current setup, clear any status and redraw the card.
 * @param {{ clearPreviews?: boolean }} [options]
 */
function refreshShareCard({ clearPreviews = false } = {}) {
  rememberShareSetup();
  els.shareCardStatus.textContent = '';
  if (clearPreviews) clearSharePreviews();
  renderShareCard();
}

/**
 * @param {Collection} entry
 * @returns {Pin[]}
 */
function sourcePinsFor(entry) {
  return entry.id === state.collectionId ? state.pins : entry.pins;
}

function rememberShareSetup() {
  if (!shareEntry) return;
  shareMemory.set(shareEntry.id, {
    format: shareFormat,
    withNotes: shareWithNotes,
    circuits: new Set(shareCircuits),
  });
}

/**
 * @param {Collection} entry
 * @returns {{ key: string, label: string, bg: string, count: number }[]}
 */
function shareCircuitOptions(entry) {
  return [...circuitGroups(sourcePinsFor(entry)).values()];
}

/**
 * @param {Collection} entry
 * @returns {Pin[]}
 */
function includedPinsFor(entry) {
  return sourcePinsFor(entry).filter((pin) => shareCircuits.has(circuitKey(pin.colour)));
}

/**
 * @param {Collection} entry
 * @param {boolean} withNotes
 * @returns {Pin[]}
 */
function pinsForShare(entry, withNotes) {
  const source = includedPinsFor(entry);
  return withNotes ? source : source.map((pin) => ({ ...pin, caption: '' }));
}

/**
 * @param {Collection} entry
 * @param {boolean} withNotes
 * @returns {string}
 */
function shareLinkFor(entry, withNotes) {
  const pins = pinsForShare(entry, withNotes);
  const current = entry.id === state.collectionId;
  return current ? urlFor(pins) : `${baseUrl()}${boardHash(pins, null)}`;
}

/**
 * @param {Collection} entry
 * @param {boolean} withNotes
 * @returns {import('./poster-ui.mjs').PosterPreview}
 */
function previewFor(entry, withNotes) {
  const cached = sharePreviews.get(withNotes);
  if (cached) return cached;
  const preview = posterPreview(entry, {
    withNotes,
    link: shareLinkFor(entry, withNotes),
    pins: includedPinsFor(entry),
  });
  sharePreviews.set(withNotes, preview);
  return preview;
}

/**
 * @param {number} bytes
 * @returns {string}
 */
function approxFileSize(bytes) {
  if (bytes >= 1024 * 1024) return `~${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `~${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** @returns {string} */
function shareHintText() {
  if (shareFormat === 'link') {
    return t(shareWithNotes ? 'share.hintLinkWithNotes' : 'share.hintLinkWithoutNotes');
  }
  return t(shareWithNotes ? 'share.hintPoster' : 'share.hintMapOnly');
}

function renderShareCircuits() {
  if (!shareEntry) return;
  const options = shareCircuitOptions(shareEntry);
  const multiple = options.length > 1;
  els.shareCircuits.hidden = !multiple;
  if (!multiple) {
    els.shareCircuitChips.replaceChildren();
    els.shareCircuitsAll.hidden = true;
    return;
  }
  const frag = document.createDocumentFragment();
  for (const option of options) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'share-circuit-chip';
    button.dataset.shareCircuit = option.key;
    const active = shareCircuits.has(option.key);
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute(
      'aria-label',
      t(active ? 'share.circuitExclude' : 'share.circuitInclude', {
        circuit: option.label,
        count: option.count,
      }),
    );
    const disc = document.createElement('span');
    disc.className = 'share-circuit-chip__disc';
    disc.setAttribute('aria-hidden', 'true');
    disc.style.setProperty('--pin-bg', option.bg);
    const text = document.createElement('span');
    text.textContent = t('share.circuitChip', { circuit: option.label, count: option.count });
    button.append(disc, text);
    button.addEventListener('click', () => toggleShareCircuit(option.key));
    frag.append(button);
  }
  els.shareCircuitChips.replaceChildren(frag);
  els.shareCircuitsAll.hidden = shareCircuits.size === options.length;
}

/**
 * @param {string} key
 * @returns {void}
 */
function toggleShareCircuit(key) {
  if (shareBusy || !shareEntry) return;
  const options = shareCircuitOptions(shareEntry);
  if (options.length <= 1) return;
  if (shareCircuits.has(key)) {
    if (shareCircuits.size === 1) {
      els.shareCardStatus.textContent = t('share.statusKeepCircuit');
      return;
    }
    shareCircuits.delete(key);
  } else {
    shareCircuits.add(key);
  }
  refreshShareCard({ clearPreviews: true });
}

export function includeAllShareCircuits() {
  if (shareBusy || !shareEntry) return;
  shareCircuits = new Set(shareCircuitOptions(shareEntry).map((option) => option.key));
  refreshShareCard({ clearPreviews: true });
}

function renderShareCard() {
  if (!shareEntry) return;
  renderShareCircuits();
  for (const button of els.shareCard.querySelectorAll('[data-share-tab]')) {
    const selected = button.getAttribute('data-share-tab') === shareFormat;
    button.classList.toggle('is-selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  }
  for (const button of els.shareCard.querySelectorAll('[data-share-notes]')) {
    const selected = (button.getAttribute('data-share-notes') === 'true') === shareWithNotes;
    button.classList.toggle('is-selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  }
  els.shareCardHint.textContent = shareHintText();
  els.shareGoBtn.textContent = t(
    shareFormat === 'link' ? 'share.goLink' : shareFormat === 'svg' ? 'share.goSvg' : 'share.goPng',
  );
  els.shareCopyBtn.hidden = shareFormat !== 'link';
  const isImage = shareFormat !== 'link';
  els.sharePreviewImage.hidden = !isImage;
  els.shareLinkPreview.hidden = isImage;
  if (isImage) {
    /* Generate both notes variants as soon as an image format is chosen, so
       the preview is ready and switching notes is instant. */
    const current = previewFor(shareEntry, shareWithNotes);
    previewFor(shareEntry, !shareWithNotes);
    els.sharePreviewImg.src = current.url;
    els.sharePreviewImg.alt = t(shareWithNotes ? 'share.previewWithNotes' : 'share.previewWithoutNotes', {
      name: shareEntry.name,
    });
    const png = `${t('share.formatPng')} ${approxFileSize(current.pngEstimateBytes)}`;
    const svg = `${t('share.formatSvg')} ${approxFileSize(current.svgBytes)}`;
    els.shareFileSize.classList.remove('is-warning');
    els.shareFileSize.textContent = t('share.fileSize', {
      first: shareFormat === 'svg' ? svg : png,
      second: shareFormat === 'svg' ? png : svg,
    });
  } else {
    els.sharePreviewImg.removeAttribute('src');
    els.sharePreviewImg.alt = '';
    const link = shareLinkFor(shareEntry, shareWithNotes);
    els.shareLinkText.textContent = link;
    const qrLabel = qrCodeLabel(shareEntry, shareWithNotes);
    const qr = qrSvg(link, { label: qrLabel });
    els.shareLinkQr.innerHTML = qr;
    els.shareLinkQr.hidden = !qr;
    const downloadLabel = t('share.downloadLabel', { label: qrLabel });
    els.shareLinkQr.setAttribute('aria-label', downloadLabel);
    els.shareLinkQr.title = downloadLabel;
    const long = linkIsLong(link);
    els.shareFileSize.classList.toggle('is-warning', long);
    els.shareFileSize.textContent = linkLengthNotice(link);
  }
}

/** @param {'png'|'svg'|'link'} format */
export function setShareFormat(format) {
  if (shareBusy || !shareEntry) return;
  if (format !== 'png' && format !== 'svg' && format !== 'link') return;
  if (shareFormat === format) return;
  shareFormat = format;
  refreshShareCard();
}

/** @param {boolean} withNotes */
export function setShareNotes(withNotes) {
  if (shareBusy || !shareEntry) return;
  const notes = Boolean(withNotes);
  if (shareWithNotes === notes) return;
  shareWithNotes = notes;
  refreshShareCard();
}
/**
 * @param {Collection} entry
 * @param {() => Element | null} [openerFallback]
 */
export function openShareCard(entry, openerFallback = () => els.savedBtn) {
  clearSharePreviews();
  shareEntry = entry;
  const remembered = shareMemory.get(entry.id);
  shareFormat = remembered?.format ?? 'png';
  shareWithNotes = remembered?.withNotes ?? true;
  const circuitKeys = shareCircuitOptions(entry).map((option) => option.key);
  const activeFilter = entry.id === state.collectionId ? state.circuitFilter : null;
  if (activeFilter && circuitKeys.includes(activeFilter)) {
    shareCircuits = new Set([activeFilter]);
  } else if (remembered?.circuits.size) {
    const restored = circuitKeys.filter((key) => remembered.circuits.has(key));
    shareCircuits = new Set(restored.length ? restored : circuitKeys);
  } else {
    shareCircuits = new Set(circuitKeys);
  }
  els.shareCardTitle.textContent = entry.name;
  els.shareCardStatus.textContent = '';
  setShareCardBusy(false);
  renderShareCard();
  if (!els.shareCard.open) {
    rememberDialogOpener(els.shareCard, openerFallback);
    els.shareCard.showModal();
  }
  const tab = els.shareCard.querySelector('[data-share-tab="png"]');
  if (tab instanceof HTMLElement) tab.focus({ preventScroll: true });
}

function cleanupShareCard() {
  clearSharePreviews();
  shareEntry = null;
  restoreDialogFocus(els.shareCard);
}

export function closeShareCard() {
  if (els.shareCard.open) els.shareCard.close();
  cleanupShareCard();
}

/** Clean up after the dialog closes (for Esc / native close events). */
export function resetShareCard() {
  if (els.shareCard.open) return;
  cleanupShareCard();
}

/**
 * @param {Collection} entry
 * @param {boolean} withNotes
 * @returns {string}
 */
function qrCodeLabel(entry, withNotes) {
  return t(withNotes ? 'share.qrWithNotes' : 'share.qrWithoutNotes', { name: entry.name });
}

/**
 * @param {string} url
 * @returns {string}
 */
function linkCopiedToast(url) {
  return t(linkIsLong(url) ? 'share.toastCopiedLong' : 'share.toastCopied');
}

/**
 * Copy the currently previewed link from the Link tab and confirm in a toast.
 *
 * @returns {Promise<void>}
 */
export async function copyShareLink() {
  if (shareBusy || !shareEntry) return;
  const url = shareLinkFor(shareEntry, shareWithNotes);
  const ok = await copyText(url);
  if (!ok) {
    els.shareCardStatus.textContent = t('share.statusCopyFailed');
    return;
  }
  els.shareCardStatus.textContent = '';
  toast(linkCopiedToast(url));
}

/**
 * Download the current Link tab QR code on its own as an SVG.
 *
 * @returns {void}
 */
export function downloadShareQr() {
  if (shareBusy || !shareEntry) return;
  const link = shareLinkFor(shareEntry, shareWithNotes);
  const label = qrCodeLabel(shareEntry, shareWithNotes);
  const svg = qrSvg(link, { label });
  if (!svg) {
    els.shareCardStatus.textContent = t('share.statusQrTooLong');
    return;
  }
  const filename = posterFileName(shareEntry.name, 'svg').replace(/\.svg$/, '-qr.svg');
  downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), filename);
  els.shareCardStatus.textContent = t('share.statusQrSaved');
}

/** Print the current poster selection, or open Save as PDF via the print dialog. */
export function printShareCard() {
  if (shareBusy || !shareEntry) return;
  printPoster(shareEntry, {
    withNotes: shareWithNotes,
    link: shareLinkFor(shareEntry, shareWithNotes),
    pins: includedPinsFor(shareEntry),
  });
}

/**
 * Run the chosen share card action: the board link, or a PNG/SVG poster with
 * notes, or the map-only variant without notes.
 *
 * @param {'link'|'png'|'svg'} [kind]
 * @param {boolean} [withNotes]
 * @returns {Promise<void>}
 */
export async function runShareOption(kind = shareFormat, withNotes = shareWithNotes) {
  if (shareBusy) return;
  const entry = shareEntry;
  if (!entry) return;
  if (kind === 'link') {
    closeShareCard();
    await shareCollection(entry, Boolean(withNotes));
    return;
  }
  const format = kind === 'svg' ? 'svg' : 'png';
  const notes = Boolean(withNotes);
  setShareCardBusy(true);
  els.shareCardStatus.textContent = t(format === 'svg' ? 'share.statusMakingSvg' : 'share.statusMakingPng');
  try {
    const status = await exportPoster(entry, {
      format,
      withNotes: notes,
      shareText: shareTextFor(pinsForShare(entry, notes)),
      link: shareLinkFor(entry, notes),
      pins: includedPinsFor(entry),
    });
    els.shareCardStatus.textContent = status;
  } catch {
    els.shareCardStatus.textContent = t('share.statusImageFailed');
  } finally {
    setShareCardBusy(false);
  }
}
/**
 * @param {Pin[]} pins
 * @returns {string}
 */
function shareTextFor(pins) {
  const count = pins.length;
  if (count > 1) return t('share.textMany', { count });
  if (!count) return t('share.textPlan');
  const pin = pins[0];
  const area = areaLabelAt(pin.x, pin.y);
  return pin.caption ? t('share.textPinWithCaption', { caption: pin.caption, area }) : t('share.textPinArea', { area });
}

/* Share a saved collection's board without switching to it. The current
   collection uses the board on screen so an unsaved edit travels too. */
/**
 * @param {Collection} entry
 * @param {boolean} [withNotes]
 * @returns {Promise<void>}
 */
async function shareCollection(entry, withNotes = true) {
  const pins = pinsForShare(entry, withNotes);
  const url = shareLinkFor(entry, withNotes);
  const text = shareTextFor(pins);
  if (navigator.share) {
    try {
      await navigator.share({ title: t('meta.appTitle'), text, url });
      return;
    } catch (error) {
      if (error && /** @type {{ name?: string }} */ (error).name === 'AbortError') return;
    }
  }
  const ok = await copyText(url);
  if (!ok) {
    toast(t('share.statusCopyFailed'));
    return;
  }
  toast(linkCopiedToast(url));
}

/**
 * @param {Pin[]} pins
 * @returns {string}
 */
function urlFor(pins) {
  return `${baseUrl()}${boardHash(pins, state.selected)}`;
}
