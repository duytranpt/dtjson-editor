/** The webview always works with LF; the TextDocument keeps its own EOL. */
export function toLf(text: string): string {
  return text.replace(/\r\n/g, '\n');
}

export function toEol(lfText: string, eol: '\n' | '\r\n'): string {
  return eol === '\n' ? lfText : lfText.replace(/\r?\n/g, '\r\n');
}
