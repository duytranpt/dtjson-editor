import { describe, expect, it } from 'vitest';
import { parseWebviewMessage } from '../../src/services/MessageHandler';
import { MAX_WEBVIEW_ERROR_LENGTH } from '../../src/types/MessageTypes';

describe('parseWebviewMessage', () => {
  it('accepts a ready message', () => {
    expect(parseWebviewMessage({ type: 'ready' })).toEqual({ type: 'ready' });
  });

  it('strips unexpected extra fields', () => {
    expect(parseWebviewMessage({ type: 'ready', injected: '<script>' })).toEqual({ type: 'ready' });
  });

  it('accepts a rendered acknowledgement with a valid version', () => {
    expect(parseWebviewMessage({ type: 'rendered', version: 3 })).toEqual({ type: 'rendered', version: 3 });
  });

  it.each([undefined, '3', -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects rendered with invalid version %j',
    (version) => {
      expect(parseWebviewMessage({ type: 'rendered', version })).toBeUndefined();
    },
  );

  it('accepts an error report and truncates oversized messages', () => {
    expect(parseWebviewMessage({ type: 'error', message: 'boom' })).toEqual({ type: 'error', message: 'boom' });
    const huge = parseWebviewMessage({ type: 'error', message: 'x'.repeat(MAX_WEBVIEW_ERROR_LENGTH + 100) });
    expect(huge).toEqual({ type: 'error', message: 'x'.repeat(MAX_WEBVIEW_ERROR_LENGTH) });
  });

  it('rejects an error report without a string message', () => {
    expect(parseWebviewMessage({ type: 'error', message: { toString: () => 'x' } })).toBeUndefined();
  });

  it('accepts a documentChanged edit', () => {
    expect(parseWebviewMessage({ type: 'documentChanged', editId: 'e1', text: '{}', baseVersion: 2, extra: 1 })).toEqual({
      type: 'documentChanged',
      editId: 'e1',
      text: '{}',
      baseVersion: 2,
    });
  });

  it.each([
    { editId: '', text: '{}', baseVersion: 1 },
    { editId: 'x'.repeat(65), text: '{}', baseVersion: 1 },
    { editId: 'e1', text: 42, baseVersion: 1 },
    { editId: 'e1', text: '{}', baseVersion: -1 },
    { editId: 'e1', text: '{}' },
  ])('rejects a malformed documentChanged %j', (fields) => {
    expect(parseWebviewMessage({ type: 'documentChanged', ...fields })).toBeUndefined();
  });

  it.each(['undo', 'redo', 'save'])('accepts documentCommand %s', (command) => {
    expect(parseWebviewMessage({ type: 'documentCommand', command })).toEqual({ type: 'documentCommand', command });
  });

  it.each(['delete', 'workbench.action.quit', undefined])('rejects documentCommand %j', (command) => {
    expect(parseWebviewMessage({ type: 'documentCommand', command })).toBeUndefined();
  });

  it('accepts openCompareFile and drops any path the webview might add', () => {
    expect(parseWebviewMessage({ type: 'openCompareFile', path: '/etc/passwd' })).toEqual({ type: 'openCompareFile' });
  });

  it.each([undefined, null, 42, 'ready', [], {}, { type: 1 }, { type: 'unknown' }, { type: 'constructor' }])(
    'rejects malformed payload %j',
    (payload) => {
      expect(parseWebviewMessage(payload)).toBeUndefined();
    },
  );
});
