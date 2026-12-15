import { describe, expect, it } from 'vitest';
import { parseExtensionMessage } from '../../webview/src/services/ExtensionMessageParser';

describe('parseExtensionMessage', () => {
  it.each([
    { type: 'updateDocument', text: '{}', version: 1 },
    { type: 'editAck', editId: '3', applied: false, version: 2 },
    { type: 'configure', settings: { indentation: 4, syncDebounceMs: 0, showStatusBar: false, defaultMode: 'text', autoExpandTree: true, maxAutoExpandDepth: 3 } },
    { type: 'documentState', isDirty: true },
    { type: 'validationResult', valid: true },
    { type: 'validationResult', valid: false, error: { message: 'Bad', line: 1, column: 2, position: 1 } },
    { type: 'commandResult', command: 'copy', ok: true, message: 'Copied' },
    { type: 'invokeAction', action: 'expandAll' },
    { type: 'invokeAction', action: 'toggleCompare' },
    { type: 'invokeAction', action: 'showText' },
    { type: 'invokeAction', action: 'showTree' },
    { type: 'compareFile', ok: true, label: 'other.json', text: '{}' },
    { type: 'compareFile', ok: false, message: 'File is too large to compare' },
  ])('accepts %j', (message) => {
    expect(parseExtensionMessage(message)).toEqual(message);
  });

  it.each([
    null,
    'updateDocument',
    { type: 'updateDocument', text: 1, version: 1 },
    { type: 'configure', settings: { indentation: 2 } },
    { type: 'configure', settings: { indentation: 2, syncDebounceMs: 300, showStatusBar: true, defaultMode: 'grid', autoExpandTree: false, maxAutoExpandDepth: 2 } },
    { type: 'validationResult', valid: false },
    { type: 'commandResult', command: 'rm -rf', ok: true, message: '' },
    { type: 'invokeAction', action: 'eval' },
    { type: 'compareFile', ok: true, label: 'other.json' },
    { type: 'compareFile', ok: 'yes', message: 'x' },
    { type: 'somethingElse' },
  ])('rejects %j', (message) => {
    expect(parseExtensionMessage(message)).toBeUndefined();
  });

  it('drops unknown fields', () => {
    expect(parseExtensionMessage({ type: 'documentState', isDirty: false, html: '<b>' })).toEqual({ type: 'documentState', isDirty: false });
  });
});
