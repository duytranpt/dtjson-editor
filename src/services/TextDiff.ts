/**
 * Minimal single-range text edit between two strings (common prefix/suffix).
 *
 * Used to write only the changed region into the TextDocument (keeps cursors
 * of other editors stable, smaller undo steps) and to map the code view
 * selection across an incoming update.
 */
export interface TextEdit {
  /** Start offset in the old text. */
  start: number;
  /** End offset (exclusive) in the old text. */
  end: number;
  /** Replacement text. */
  text: string;
}

export function computeTextEdit(oldText: string, newText: string): TextEdit | undefined {
  if (oldText === newText) {
    return undefined;
  }
  const maxPrefix = Math.min(oldText.length, newText.length);
  let prefix = 0;
  while (prefix < maxPrefix && oldText.charCodeAt(prefix) === newText.charCodeAt(prefix)) {
    prefix++;
  }
  while (prefix > 0 && isInsideUnit(oldText, prefix)) {
    prefix--;
  }

  const maxSuffix = Math.min(oldText.length, newText.length) - prefix;
  let suffix = 0;
  while (
    suffix < maxSuffix &&
    oldText.charCodeAt(oldText.length - 1 - suffix) === newText.charCodeAt(newText.length - 1 - suffix)
  ) {
    suffix++;
  }
  while (suffix > 0 && (isInsideUnit(oldText, oldText.length - suffix) || isInsideUnit(newText, newText.length - suffix))) {
    suffix--;
  }

  return { start: prefix, end: oldText.length - suffix, text: newText.slice(prefix, newText.length - suffix) };
}

/** Maps an offset in the old text to the corresponding offset after `edit`. */
export function mapOffset(offset: number, edit: TextEdit): number {
  if (offset <= edit.start) {
    return offset;
  }
  if (offset >= edit.end) {
    return offset + edit.text.length - (edit.end - edit.start);
  }
  // Inside the replaced region: move to the end of the inserted text.
  return edit.start + edit.text.length;
}

/**
 * True when `index` would split a surrogate pair or a CRLF sequence; such
 * offsets are not valid edit boundaries.
 */
function isInsideUnit(text: string, index: number): boolean {
  if (index <= 0 || index >= text.length) {
    return false;
  }
  const before = text.charCodeAt(index - 1);
  const after = text.charCodeAt(index);
  const splitsSurrogate = before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff;
  const splitsCrlf = before === 13 && after === 10;
  return splitsSurrogate || splitsCrlf;
}
