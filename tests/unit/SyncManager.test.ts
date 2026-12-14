import { beforeEach, describe, expect, it } from 'vitest';
import type { JsonValidationResult } from '../../src/services/JsonValidator';
import type { WebviewMessage } from '../../src/types/MessageTypes';
import {
  LARGE_DOCUMENT_DEBOUNCE_MS,
  LARGE_DOCUMENT_LENGTH,
  type Scheduler,
  SyncManager,
  type SyncView,
} from '../../webview/src/services/SyncManager';

class FakeScheduler implements Scheduler {
  private tasks = new Map<number, () => void>();
  private nextId = 0;
  delays: number[] = [];
  setTimeout(callback: () => void, ms: number): unknown {
    const id = ++this.nextId;
    this.tasks.set(id, callback);
    this.delays.push(ms);
    return id;
  }
  clearTimeout(handle: unknown): void {
    this.tasks.delete(handle as number);
  }
  get pending(): number {
    return this.tasks.size;
  }
  runAll(): void {
    const tasks = [...this.tasks.values()];
    this.tasks.clear();
    for (const task of tasks) task();
  }
}

class FakeView implements SyncView {
  texts: string[] = [];
  trees: unknown[] = [];
  validations: JsonValidationResult[] = [];
  /** Simulates input the code view still holds back when a flush starts. */
  heldBackInput: (() => void) | undefined;
  flushPendingInput(): void {
    const input = this.heldBackInput;
    this.heldBackInput = undefined;
    input?.();
  }
  showText(text: string): void {
    this.texts.push(text);
  }
  showTree(value: unknown): void {
    this.trees.push(value);
  }
  lineTexts: string[] = [];
  showValidation(result: JsonValidationResult, text: string): void {
    this.validations.push(result);
    this.lineTexts.push(text);
  }
  get lastValidation(): JsonValidationResult | undefined {
    return this.validations.at(-1);
  }
}

const VALID = '{\n  "name": "John",\n  "age": 25\n}\n';
const INVALID = '{\n  "name": "John",\n  "age":\n}\n';

describe('SyncManager', () => {
  let view: FakeView;
  let scheduler: FakeScheduler;
  let sent: WebviewMessage[];
  let sync: SyncManager;

  beforeEach(() => {
    view = new FakeView();
    scheduler = new FakeScheduler();
    sent = [];
    sync = new SyncManager(view, (message) => sent.push(message), { codeInputDelayMs: 0 }, scheduler);
    sync.configure({ indentation: 2, syncDebounceMs: 300, showStatusBar: true, defaultMode: 'tree', autoExpandTree: false, maxAutoExpandDepth: 2 });
  });

  describe('document initialization', () => {
    it('renders the snapshot in both views without writing back', () => {
      expect(sync.receiveDocument(VALID, 1)).toBe(true);
      expect(view.texts).toEqual([VALID]);
      expect(view.trees).toEqual([{ name: 'John', age: 25 }]);
      expect(view.lastValidation?.valid).toBe(true);
      expect(sent).toEqual([]);
    });

    it('shows invalid text and reports the error without a tree', () => {
      sync.receiveDocument(INVALID, 1);
      expect(view.texts).toEqual([INVALID]);
      expect(view.trees).toEqual([]);
      expect(view.lastValidation).toMatchObject({ valid: false, error: { line: 4, column: 1 } });
    });
  });

  describe('Scenario A – tree to code', () => {
    it('serializes with the configured indentation, keeps the trailing newline and sends after the debounce', () => {
      sync.receiveDocument(VALID, 1);
      sync.configure({ indentation: 4, syncDebounceMs: 300, showStatusBar: true, defaultMode: 'tree', autoExpandTree: false, maxAutoExpandDepth: 2 });

      sync.treeEdited({ name: 'Jane', age: 25 });

      const expected = '{\n    "name": "Jane",\n    "age": 25\n}\n';
      expect(view.texts.at(-1)).toBe(expected); // code view updated immediately
      expect(view.trees).toHaveLength(1); // tree is not re-rendered with its own value
      expect(sent).toEqual([]);

      scheduler.runAll();
      expect(sent).toEqual([{ type: 'documentChanged', editId: '1', text: expected, baseVersion: 1 }]);
    });
  });

  describe('Scenario B – code to tree', () => {
    it('debounces, validates, updates the tree and sends one edit for a burst of typing', () => {
      sync.receiveDocument(VALID, 1);
      sync.codeEdited(VALID.replace('25', '2'));
      sync.codeEdited(VALID.replace('25', '26'));
      expect(scheduler.pending).toBe(1);
      expect(view.trees).toHaveLength(1);

      scheduler.runAll();
      expect(view.trees.at(-1)).toEqual({ name: 'John', age: 26 });
      expect(sent).toEqual([
        { type: 'documentChanged', editId: '1', text: VALID.replace('25', '26'), baseVersion: 1 },
      ]);
    });

    it('does not send when the text ends up unchanged', () => {
      sync.receiveDocument(VALID, 1);
      sync.codeEdited(`${VALID} `);
      sync.codeEdited(VALID);
      scheduler.runAll();
      expect(sent).toEqual([]);
    });
  });

  describe('Scenario C – invalid JSON', () => {
    it('keeps the user text, keeps the last valid tree, and still writes the text to the document', () => {
      sync.receiveDocument(VALID, 1);
      sync.codeEdited(INVALID);
      scheduler.runAll();

      expect(view.texts).toEqual([VALID]); // the user's text is never replaced
      expect(view.trees).toEqual([{ name: 'John', age: 25 }]); // last valid tree stays
      expect(view.lastValidation).toMatchObject({ valid: false });
      expect(sent).toEqual([{ type: 'documentChanged', editId: '1', text: INVALID, baseVersion: 1 }]);
    });

    it('resumes tree synchronization once the text is valid again', () => {
      sync.receiveDocument(VALID, 1);
      sync.codeEdited(INVALID);
      scheduler.runAll();
      sync.receiveAck(true, 2);

      const fixed = VALID.replace('25', '30');
      sync.codeEdited(fixed);
      scheduler.runAll();
      expect(view.lastValidation?.valid).toBe(true);
      expect(view.trees.at(-1)).toEqual({ name: 'John', age: 30 });
      expect(sent.at(-1)).toEqual({ type: 'documentChanged', editId: '2', text: fixed, baseVersion: 2 });
    });
  });

  describe('versions and acknowledgements', () => {
    it('uses the acknowledged version as the base of the next edit', () => {
      sync.receiveDocument(VALID, 1);
      sync.codeEdited('{}');
      scheduler.runAll();
      sync.receiveAck(true, 2);
      sync.codeEdited('[]');
      scheduler.runAll();
      expect(sent.map((message) => message.type === 'documentChanged' && message.baseVersion)).toEqual([1, 2]);
    });

    it('ignores snapshots older than the current version', () => {
      sync.receiveDocument(VALID, 5);
      expect(sync.receiveDocument('{}', 4)).toBe(false);
      expect(view.texts).toEqual([VALID]);
    });

    it('treats a snapshot equal to the local text as a no-op (no cursor reset)', () => {
      sync.receiveDocument(VALID, 1);
      sync.codeEdited('{}');
      scheduler.runAll();
      expect(sync.receiveDocument('{}', 2)).toBe(true);
      expect(view.texts).toEqual([VALID]);
    });

    it('lets an external snapshot win over un-flushed local edits', () => {
      sync.receiveDocument(VALID, 1);
      sync.codeEdited('{"local": true}');
      sync.receiveDocument('{"external": true}', 2);

      expect(scheduler.pending).toBe(0);
      expect(view.texts.at(-1)).toBe('{"external": true}');
      expect(view.trees.at(-1)).toEqual({ external: true });
      scheduler.runAll();
      expect(sent).toEqual([]);
    });
  });

  describe('code view input delay', () => {
    it('subtracts the delay the code view already applied, but never goes negative', () => {
      const delayed = new SyncManager(view, (message) => sent.push(message), { codeInputDelayMs: 300 }, scheduler);
      delayed.configure({ indentation: 2, syncDebounceMs: 500, showStatusBar: true, defaultMode: 'tree', autoExpandTree: false, maxAutoExpandDepth: 2 });
      delayed.receiveDocument(VALID, 1);
      delayed.codeEdited('{}');
      delayed.configure({ indentation: 2, syncDebounceMs: 100, showStatusBar: true, defaultMode: 'tree', autoExpandTree: false, maxAutoExpandDepth: 2 });
      delayed.codeEdited('[]');
      delayed.treeEdited({});
      expect(scheduler.delays).toEqual([200, 0, 100]);
    });
  });

  describe('large documents', () => {
    it('uses at least the large-document delay so parsing does not run on every pause', () => {
      const large = `{"blob":"${'x'.repeat(LARGE_DOCUMENT_LENGTH)}"}`;
      sync.receiveDocument(large, 1);
      sync.codeEdited(`${large} `);
      sync.treeEdited({ blob: 'y' });
      expect(scheduler.delays).toEqual([LARGE_DOCUMENT_DEBOUNCE_MS, 300]);
    });
  });

  describe('refresh', () => {
    it('re-renders the same snapshot from scratch after forgetDocument', () => {
      sync.receiveDocument(VALID, 3);
      sync.forgetDocument();
      expect(sync.receiveDocument(VALID, 3)).toBe(true);
      expect(view.texts).toEqual([VALID, VALID]);
      expect(view.trees).toHaveLength(2);
    });
  });

  describe('document commands', () => {
    it('passes the shown text along with validation (status bar line count)', () => {
      sync.receiveDocument(VALID, 1);
      sync.treeEdited({ a: 1 });
      expect(view.lineTexts).toEqual([VALID, '{\n  "a": 1\n}\n']);
    });

    it('includes input the code view was still holding back', () => {
      sync.receiveDocument(VALID, 1);
      view.heldBackInput = () => sync.codeEdited('{"typed": "just now"}');
      sync.runCommand('save');
      expect(sent).toEqual([
        { type: 'documentChanged', editId: '1', text: '{"typed": "just now"}', baseVersion: 1 },
        { type: 'documentCommand', command: 'save' },
      ]);
    });

    it('flushes pending edits before the command so the host applies them first', () => {
      sync.receiveDocument(VALID, 1);
      sync.codeEdited('{}');
      sync.runCommand('undo');
      expect(sent.map((message) => message.type)).toEqual(['documentChanged', 'documentCommand']);
      expect(scheduler.pending).toBe(0);
    });

    it('sends only the command when nothing is pending', () => {
      sync.receiveDocument(VALID, 1);
      sync.runCommand('save');
      expect(sent).toEqual([{ type: 'documentCommand', command: 'save' }]);
    });
  });
});
