import type { JsonSyntaxError } from '../../../src/services/JsonValidator';
import type { DocumentCommand, EditorAction, EditorMode, ExtensionMessage } from '../../../src/types/MessageTypes';

const DOCUMENT_COMMANDS: ReadonlyArray<DocumentCommand> = ['undo', 'redo', 'save', 'format', 'minify', 'validate', 'copy', 'refresh'];
const MODES: ReadonlyArray<EditorMode> = ['tree', 'text'];
const EDITOR_ACTIONS: ReadonlyArray<EditorAction> = ['format', 'minify', 'validate', 'copy', 'refresh', 'expandAll', 'collapseAll', 'search', 'toggleCompare', 'showText', 'showTree'];

/**
 * Validates messages arriving on `window.message`. The host is trusted, but the
 * channel is shared with anything that can post to the window, so only
 * well-formed protocol messages are passed on.
 */
export function parseExtensionMessage(data: unknown): ExtensionMessage | undefined {
  if (typeof data !== 'object' || data === null) {
    return undefined;
  }
  const m = data as Record<string, unknown>;
  switch (m['type']) {
    case 'updateDocument':
      return typeof m['text'] === 'string' && isVersion(m['version'])
        ? { type: 'updateDocument', text: m['text'], version: m['version'] }
        : undefined;
    case 'editAck':
      return typeof m['editId'] === 'string' && typeof m['applied'] === 'boolean' && isVersion(m['version'])
        ? { type: 'editAck', editId: m['editId'], applied: m['applied'], version: m['version'] }
        : undefined;
    case 'configure': {
      const settings = m['settings'] as Record<string, unknown> | null | undefined;
      if (
        typeof settings === 'object' &&
        settings !== null &&
        typeof settings['indentation'] === 'number' &&
        typeof settings['syncDebounceMs'] === 'number' &&
        typeof settings['showStatusBar'] === 'boolean' &&
        isOneOf(settings['defaultMode'], MODES) &&
        typeof settings['autoExpandTree'] === 'boolean' &&
        typeof settings['maxAutoExpandDepth'] === 'number'
      ) {
        return {
          type: 'configure',
          settings: {
            indentation: settings['indentation'],
            syncDebounceMs: settings['syncDebounceMs'],
            showStatusBar: settings['showStatusBar'],
            defaultMode: settings['defaultMode'],
            autoExpandTree: settings['autoExpandTree'],
            maxAutoExpandDepth: settings['maxAutoExpandDepth'],
          },
        };
      }
      return undefined;
    }
    case 'documentState':
      return typeof m['isDirty'] === 'boolean' ? { type: 'documentState', isDirty: m['isDirty'] } : undefined;
    case 'validationResult': {
      if (m['valid'] === true) return { type: 'validationResult', valid: true };
      const error = parseSyntaxError(m['error']);
      return m['valid'] === false && error ? { type: 'validationResult', valid: false, error } : undefined;
    }
    case 'commandResult':
      return isOneOf(m['command'], DOCUMENT_COMMANDS) && typeof m['ok'] === 'boolean' && typeof m['message'] === 'string'
        ? { type: 'commandResult', command: m['command'], ok: m['ok'], message: m['message'] }
        : undefined;
    case 'invokeAction':
      return isOneOf(m['action'], EDITOR_ACTIONS) ? { type: 'invokeAction', action: m['action'] } : undefined;
    case 'compareFile':
      if (m['ok'] === true && typeof m['label'] === 'string' && typeof m['text'] === 'string') {
        return { type: 'compareFile', ok: true, label: m['label'], text: m['text'] };
      }
      return m['ok'] === false && typeof m['message'] === 'string'
        ? { type: 'compareFile', ok: false, message: m['message'] }
        : undefined;
    default:
      return undefined;
  }
}

function parseSyntaxError(value: unknown): JsonSyntaxError | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const e = value as Record<string, unknown>;
  if (typeof e['message'] !== 'string') return undefined;
  const error: JsonSyntaxError = { message: e['message'] };
  if (typeof e['line'] === 'number') error.line = e['line'];
  if (typeof e['column'] === 'number') error.column = e['column'];
  if (typeof e['position'] === 'number') error.position = e['position'];
  return error;
}

function isVersion(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isOneOf<T extends string>(value: unknown, allowed: ReadonlyArray<T>): value is T {
  return (allowed as ReadonlyArray<unknown>).includes(value);
}
