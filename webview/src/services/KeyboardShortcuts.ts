import type { DocumentCommand } from '../../../src/types/MessageTypes';

export interface ShortcutEvent {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

/**
 * Document-level shortcuts the webview must not handle itself.
 *
 * Undo/redo: the editors inside the webview keep their own history, while VS
 * Code also runs `undo` on the TextDocument for the same keypress. Routing them
 * to the host makes the TextDocument the only undo history.
 * Save: pending (debounced) edits must reach the document before saving.
 *
 * Matches VS Code's own webview check (Ctrl or Cmd on every platform).
 */
export function documentCommandForShortcut(event: ShortcutEvent): DocumentCommand | undefined {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) {
    return undefined;
  }
  switch (event.key.toLowerCase()) {
    case 'z':
      return event.shiftKey ? 'redo' : 'undo';
    case 'y':
      return event.shiftKey ? undefined : 'redo';
    case 's':
      // Shift+S is "Save As": leave it to VS Code.
      return event.shiftKey ? undefined : 'save';
    default:
      return undefined;
  }
}

/**
 * Shortcuts VS Code must still handle itself, but only after pending edits were
 * flushed: Save As (Shift+Ctrl/Cmd+S) opens a dialog for the document's
 * current content.
 */
export function isFlushBeforeShortcut(event: ShortcutEvent): boolean {
  return (event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey && event.key.toLowerCase() === 's';
}

/**
 * Installs a capture-phase listener so the shortcut is consumed before it
 * reaches CodeMirror/tree handlers or VS Code's own forwarding.
 *
 * `runLocally` gets the first chance at undo/redo: an editor that is not the
 * document (the compare side) handles them itself and returns true. The event
 * is consumed either way, otherwise VS Code would also undo the document.
 */
export function installDocumentShortcuts(
  target: Window,
  onCommand: (command: DocumentCommand) => void,
  onFlush: () => void,
  runLocally: (target: EventTarget | null, command: 'undo' | 'redo') => boolean = () => false,
): void {
  target.addEventListener(
    'keydown',
    (event) => {
      if (isFlushBeforeShortcut(event)) {
        onFlush(); // and let VS Code see the key
        return;
      }
      const command = documentCommandForShortcut(event);
      if (!command) {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      if ((command === 'undo' || command === 'redo') && runLocally(event.target, command)) {
        return;
      }
      onCommand(command);
    },
    { capture: true },
  );
}
