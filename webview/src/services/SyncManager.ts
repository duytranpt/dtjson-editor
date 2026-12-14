import { formatJson } from '../../../src/services/JsonFormatter';
import { type JsonValidationResult, validateJson } from '../../../src/services/JsonValidator';
import type { DocumentCommand, EditorSettings, WebviewMessage } from '../../../src/types/MessageTypes';

/** What the SyncManager needs from the UI. Implemented by App. */
export interface SyncView {
  /** Replace the code view text (never called with the text the code view already shows). */
  showText(text: string): void;
  /** Show a valid JSON value in the tree view. */
  showTree(value: unknown): void;
  /** Validation state of `text` (the text now shown in the code view). */
  showValidation(result: JsonValidationResult, text: string): void;
  /**
   * Emit input the code view is still holding back (its own debounce), via
   * `codeEdited`, synchronously. Called before every flush.
   */
  flushPendingInput(): void;
}

export interface SyncManagerOptions {
  /**
   * Debounce the code view already applies before reporting a change; it is
   * subtracted from `syncDebounceMs` so total latency matches the setting.
   */
  codeInputDelayMs: number;
}

export interface Scheduler {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const browserScheduler: Scheduler = {
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export const DEFAULT_SETTINGS: EditorSettings = {
  indentation: 2,
  syncDebounceMs: 300,
  showStatusBar: true,
  defaultMode: 'tree',
  autoExpandTree: false,
  maxAutoExpandDepth: 2,
};

/** Above this size (UTF-16 code units ≈ bytes for JSON) a document counts as large. */
export const LARGE_DOCUMENT_LENGTH = 10 * 1024 * 1024;
/** Minimum sync delay for large documents, so parsing does not run on every pause in typing. */
export const LARGE_DOCUMENT_DEBOUNCE_MS = 1000;

/**
 * Webview half of the synchronization.
 *
 * Data flow:
 *   code edit  -> (debounce) validate -> tree (if valid) -> documentChanged
 *   tree edit  -> serialize -> code view -> (debounce) documentChanged
 *   host snapshot -> code view + tree (if valid); discards un-flushed local edits
 *
 * Invalid text is still written to the document (it is the user's text), but
 * the tree keeps showing the last valid value until the text parses again.
 */
export class SyncManager {
  private settings: EditorSettings = DEFAULT_SETTINGS;
  /** Latest document version seen (snapshot or acknowledged own edit). Sent as baseVersion. */
  private documentVersion = -1;
  /** Text the document has, or will have once in-flight edits land. */
  private documentText: string | undefined;
  /** Text currently shown in the code view. */
  private localText: string | undefined;
  /** Whether tree + validation state already reflect `localText`. */
  private isTreeInSync = false;
  private flushTimer: unknown;
  private editCounter = 0;

  constructor(
    private readonly view: SyncView,
    private readonly post: (message: WebviewMessage) => void,
    private readonly options: SyncManagerOptions = { codeInputDelayMs: 0 },
    private readonly scheduler: Scheduler = browserScheduler,
  ) {}

  configure(settings: EditorSettings): void {
    this.settings = settings;
  }

  /**
   * Snapshot from the host. Returns false when it is older than what the
   * webview already has (nothing rendered).
   */
  receiveDocument(text: string, version: number): boolean {
    if (version < this.documentVersion) {
      return false;
    }
    // The document is the source of truth: a newer snapshot wins over local
    // edits that were not flushed yet.
    this.cancelFlush();
    this.documentVersion = version;
    this.documentText = text;

    if (text !== this.localText) {
      this.localText = text;
      this.view.showText(text);
      this.isTreeInSync = false;
    }
    if (!this.isTreeInSync) {
      this.syncTree(text);
    }
    return true;
  }

  receiveAck(applied: boolean, version: number): void {
    // A rejected edit is always followed (or preceded) by an authoritative snapshot.
    if (applied && version > this.documentVersion) {
      this.documentVersion = version;
    }
  }

  /** The user typed in the code view. */
  codeEdited(text: string): void {
    this.localText = text;
    this.isTreeInSync = false;
    this.scheduleFlush(Math.max(0, this.effectiveDebounceMs() - this.options.codeInputDelayMs));
  }

  /** The user changed the tree; `value` is always valid JSON. */
  treeEdited(value: unknown): void {
    const trailingNewline = this.localText?.endsWith('\n') ? '\n' : '';
    const text = formatJson(value, this.settings.indentation) + trailingNewline;
    if (text !== this.localText) {
      this.localText = text;
      this.view.showText(text);
    }
    this.view.showValidation({ valid: true, value }, text);
    this.isTreeInSync = true;
    this.scheduleFlush(this.effectiveDebounceMs());
  }

  /**
   * Drops everything known about the document so the next snapshot is
   * rendered from scratch (Refresh). Call after flushing.
   */
  forgetDocument(): void {
    this.cancelFlush();
    this.documentVersion = -1;
    this.documentText = undefined;
    this.localText = undefined;
    this.isTreeInSync = false;
  }

  /** Flushes pending edits, then asks the host to run `command` (ordering is preserved by the host). */
  runCommand(command: DocumentCommand): void {
    this.flush();
    this.post({ type: 'documentCommand', command });
  }

  /** Validates and sends pending local changes now (including input the code view still holds). */
  flush(): void {
    this.view.flushPendingInput();
    this.cancelFlush();
    const text = this.localText;
    if (text === undefined) {
      return;
    }
    if (!this.isTreeInSync) {
      this.syncTree(text);
    }
    if (text !== this.documentText) {
      this.documentText = text;
      this.post({
        type: 'documentChanged',
        editId: String(++this.editCounter),
        text,
        baseVersion: this.documentVersion,
      });
    }
  }

  private syncTree(text: string): void {
    const result = validateJson(text);
    this.view.showValidation(result, text);
    if (result.valid) {
      this.view.showTree(result.value);
    }
    this.isTreeInSync = true;
  }

  private effectiveDebounceMs(): number {
    const isLarge = (this.localText?.length ?? 0) > LARGE_DOCUMENT_LENGTH;
    return isLarge ? Math.max(this.settings.syncDebounceMs, LARGE_DOCUMENT_DEBOUNCE_MS) : this.settings.syncDebounceMs;
  }

  private scheduleFlush(delayMs: number): void {
    this.cancelFlush();
    this.flushTimer = this.scheduler.setTimeout(() => {
      this.flushTimer = undefined;
      this.flush();
    }, delayMs);
  }

  private cancelFlush(): void {
    if (this.flushTimer !== undefined) {
      this.scheduler.clearTimeout(this.flushTimer);
      this.flushTimer = undefined;
    }
  }
}
