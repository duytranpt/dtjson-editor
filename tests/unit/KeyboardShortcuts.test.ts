import { describe, expect, it } from 'vitest';
import {
  documentCommandForShortcut,
  installDocumentShortcuts,
  isFlushBeforeShortcut,
} from '../../webview/src/services/KeyboardShortcuts';

const key = (k: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...mods,
});

describe('documentCommandForShortcut', () => {
  it.each([
    [key('z', { metaKey: true }), 'undo'],
    [key('z', { ctrlKey: true }), 'undo'],
    [key('Z', { metaKey: true, shiftKey: true }), 'redo'],
    [key('y', { ctrlKey: true }), 'redo'],
    [key('s', { metaKey: true }), 'save'],
    [key('s', { ctrlKey: true }), 'save'],
  ])('maps %j to %s', (event, command) => {
    expect(documentCommandForShortcut(event)).toBe(command);
  });

  it.each([
    key('z'),
    key('s', { metaKey: true, shiftKey: true }),
    key('z', { metaKey: true, altKey: true }),
    key('c', { metaKey: true }),
    key('f', { metaKey: true }),
  ])('leaves %j alone', (event) => {
    expect(documentCommandForShortcut(event)).toBeUndefined();
  });
});

describe('isFlushBeforeShortcut', () => {
  it('matches Save As on both platforms only', () => {
    expect(isFlushBeforeShortcut(key('S', { metaKey: true, shiftKey: true }))).toBe(true);
    expect(isFlushBeforeShortcut(key('s', { ctrlKey: true, shiftKey: true }))).toBe(true);
    expect(isFlushBeforeShortcut(key('s', { metaKey: true }))).toBe(false);
    expect(isFlushBeforeShortcut(key('s', { metaKey: true, shiftKey: true, altKey: true }))).toBe(false);
  });
});

describe('installDocumentShortcuts', () => {
  /** Installs the listener on a fake window and returns a function that fires a keydown. */
  function setup(runLocally?: (target: EventTarget | null, command: 'undo' | 'redo') => boolean) {
    let listener: ((event: KeyboardEvent) => void) | undefined;
    const target = { addEventListener: (_type: string, l: (event: KeyboardEvent) => void) => (listener = l) } as unknown as Window;
    const commands: string[] = [];
    const flushes: number[] = [];
    installDocumentShortcuts(target, (command) => commands.push(command), () => flushes.push(1), runLocally);
    const fire = (k: string, mods: Parameters<typeof key>[1], eventTarget: unknown = null) => {
      const event = { ...key(k, mods), target: eventTarget, defaultPrevented: false, stopped: false,
        preventDefault() { this.defaultPrevented = true; }, stopImmediatePropagation() { this.stopped = true; } };
      listener?.(event as unknown as KeyboardEvent);
      return event;
    };
    return { fire, commands, flushes };
  }

  it('routes undo/redo/save to the document and consumes the key', () => {
    const { fire, commands } = setup();
    const event = fire('z', { metaKey: true });
    fire('z', { ctrlKey: true, shiftKey: true });
    fire('s', { metaKey: true });
    expect(commands).toEqual(['undo', 'redo', 'save']);
    expect([event.defaultPrevented, event.stopped]).toEqual([true, true]);
  });

  it('lets an editor that is not the document (compare side) run undo/redo itself', () => {
    const compareEditor = { id: 'compare' } as unknown as EventTarget;
    const local: string[] = [];
    const { fire, commands } = setup((target, command) => {
      if (target !== compareEditor) return false;
      local.push(command);
      return true;
    });
    const event = fire('z', { metaKey: true }, compareEditor);
    fire('y', { ctrlKey: true }, compareEditor);
    fire('s', { metaKey: true }, compareEditor);
    fire('z', { metaKey: true }, { id: 'document' });
    expect(local).toEqual(['undo', 'redo']);
    expect(commands).toEqual(['save', 'undo']);
    // Still consumed, or VS Code would undo the document as well.
    expect([event.defaultPrevented, event.stopped]).toEqual([true, true]);
  });

  it('flushes before Save As and leaves the key to VS Code', () => {
    const { fire, commands, flushes } = setup();
    const event = fire('S', { metaKey: true, shiftKey: true });
    expect(flushes).toEqual([1]);
    expect(commands).toEqual([]);
    expect([event.defaultPrevented, event.stopped]).toEqual([false, false]);
  });
});
