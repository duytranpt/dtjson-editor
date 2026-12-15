/** True inside VS Code on macOS (Cmd is the primary modifier). */
export const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** Formats a shortcut for tooltips, e.g. "⇧⌘F" on macOS and "Ctrl+Shift+F" elsewhere. */
/** Toggle Compare: Ctrl+Cmd+C / Ctrl+Alt+C (Cmd+Alt+C is taken by VS Code, Cmd+Alt+D by macOS). */
export const TOGGLE_COMPARE_SHORTCUT = isMac ? '⌃⌘C' : 'Ctrl+Alt+C';

export function shortcutLabel(key: string, shift = false): string {
  return isMac ? `${shift ? '⇧' : ''}⌘${key}` : `Ctrl+${shift ? 'Shift+' : ''}${key}`;
}
