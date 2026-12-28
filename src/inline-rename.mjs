/**
 * Shared keyboard/blur wiring for an inline rename field.
 *
 * Enter and blur commit, Escape cancels, and no path reports the same edit
 * twice (hiding an input fires blur after Enter/Escape).
 *
 * @typedef {'enter' | 'escape' | 'blur'} RenameReason
 * @param {HTMLInputElement} input
 * @param {{
 *   onCommit: (value: string, reason: RenameReason) => void,
 *   onCancel: (reason: RenameReason) => void,
 * }} handlers
 * @returns {{ reset: () => void }}
 */
export function wireInlineRename(input, { onCommit, onCancel }) {
  let settled = false;
  /** @param {boolean} save @param {RenameReason} reason */
  const finish = (save, reason) => {
    if (settled) return;
    settled = true;
    if (save) onCommit(input.value, reason);
    else onCancel(reason);
  };
  input.addEventListener('keydown', (event) => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      finish(true, 'enter');
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      finish(false, 'escape');
    }
  });
  input.addEventListener('blur', () => finish(true, 'blur'));
  return {
    reset() {
      settled = false;
    },
  };
}
