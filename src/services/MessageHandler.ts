import {
  type DocumentCommand,
  MAX_EDIT_ID_LENGTH,
  MAX_WEBVIEW_ERROR_LENGTH,
  type WebviewMessage,
} from '../types/MessageTypes';

const DOCUMENT_COMMANDS: ReadonlyArray<DocumentCommand> = [
  'undo',
  'redo',
  'save',
  'format',
  'minify',
  'validate',
  'copy',
  'refresh',
];

/**
 * Validates an untrusted payload coming from the Webview.
 *
 * Webview content is treated as untrusted input: anything that does not match
 * the declared protocol is rejected instead of being cast, and only the
 * declared fields are copied over.
 */
export function parseWebviewMessage(raw: unknown): WebviewMessage | undefined {
  if (typeof raw !== 'object' || raw === null) {
    return undefined;
  }
  const payload = raw as Record<string, unknown>;
  switch (payload['type']) {
    case 'ready':
      return { type: 'ready' };
    case 'rendered': {
      const version = payload['version'];
      return isDocumentVersion(version) ? { type: 'rendered', version } : undefined;
    }
    case 'error': {
      const message = payload['message'];
      return typeof message === 'string'
        ? { type: 'error', message: message.slice(0, MAX_WEBVIEW_ERROR_LENGTH) }
        : undefined;
    }
    case 'documentChanged': {
      const { editId, text, baseVersion } = payload;
      if (isEditId(editId) && typeof text === 'string' && isDocumentVersion(baseVersion)) {
        return { type: 'documentChanged', editId, text, baseVersion };
      }
      return undefined;
    }
    case 'documentCommand': {
      const command = payload['command'];
      return isDocumentCommand(command) ? { type: 'documentCommand', command } : undefined;
    }
    case 'openCompareFile':
      return { type: 'openCompareFile' };
    default:
      return undefined;
  }
}

function isDocumentVersion(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isEditId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_EDIT_ID_LENGTH;
}

function isDocumentCommand(value: unknown): value is DocumentCommand {
  return (DOCUMENT_COMMANDS as ReadonlyArray<unknown>).includes(value);
}
