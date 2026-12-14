/** True inside VS Code on macOS (Cmd is the primary modifier). */
export const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** Formats a shortcut for tooltips, e.g. "⇧⌘F" on macOS and "Ctrl+Shift+F" elsewhere. */
export function shortcutLabel(key: string, shift = false): string {
  return isMac ? `${shift ? '⇧' : ''}⌘${key}` : `Ctrl+${shift ? 'Shift+' : ''}${key}`;
}
