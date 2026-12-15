import * as vscode from 'vscode';
import { pickCompareFile, readCompareFile } from '../services/CompareFile';
import { readEditorSettings, SETTINGS_SECTION } from '../services/EditorSettings';
import { reformatJsonText } from '../services/JsonFormatter';
import { describeJsonError, validateJson } from '../services/JsonValidator';
import { parseWebviewMessage } from '../services/MessageHandler';
import type { DocumentCommand, EditorAction, ExtensionMessage, WebviewMessage } from '../types/MessageTypes';
import { toLf } from '../utils/eol';
import type { DocumentManager } from './DocumentManager';

export interface WebviewSessionHooks {
  onRendered(version: number): void;
  onWebviewError(message: string): void;
}

let nextSessionId = 0;

/**
 * Synchronizes one webview panel with its TextDocument.
 *
 * Loop prevention, in short:
 * - Webview -> document: edits go through DocumentManager, which flags the
 *   change as this session's own echo; the session then does not post it back.
 * - Document -> webview: every other change (other editors, other webviews,
 *   undo/redo, revert, external file change) is posted as `updateDocument`,
 *   and its version is recorded as `externalVersion`.
 * - Staleness: an edit whose `baseVersion` predates `externalVersion` was made
 *   on content the webview no longer shows, so it is rejected instead of
 *   overwriting the newer change.
 */
export class WebviewSession implements vscode.Disposable {
  private readonly id = `webview-${++nextSessionId}`;
  private readonly disposables: vscode.Disposable[] = [];
  /** Latest document version pushed to the webview that it did not produce itself. */
  private externalVersion = -1;
  /** Messages are handled strictly in order (an edit must land before a following undo/save). */
  private messageQueue: Promise<void> = Promise.resolve();
  /** Last dirty state sent to the webview. */
  private postedDirty: boolean | undefined;

  constructor(
    private readonly document: vscode.TextDocument,
    private readonly panel: vscode.WebviewPanel,
    private readonly documentManager: DocumentManager,
    private readonly log: vscode.LogOutputChannel,
    private readonly hooks: WebviewSessionHooks,
  ) {
    this.disposables.push(
      panel.webview.onDidReceiveMessage((raw: unknown) => this.enqueueMessage(raw)),
      vscode.workspace.onDidChangeTextDocument((event) => this.handleDocumentChange(event)),
      vscode.workspace.onDidSaveTextDocument((saved) => {
        if (saved.uri.toString() === document.uri.toString()) this.postDirtyState();
      }),
      vscode.workspace.onDidChangeConfiguration((event) => {
        if (event.affectsConfiguration(SETTINGS_SECTION, document.uri)) {
          this.postSettings();
        }
      }),
    );
  }

  /** True while this session's panel is the active editor. */
  get isActive(): boolean {
    return this.panel.active;
  }

  /** Runs a toolbar action in the webview (entry point for VS Code commands/keybindings). */
  invokeAction(action: EditorAction): void {
    this.post({ type: 'invokeAction', action });
  }

  dispose(): void {
    for (const disposable of this.disposables.splice(0)) {
      disposable.dispose();
    }
  }

  private handleDocumentChange(event: vscode.TextDocumentChangeEvent): void {
    if (event.document.uri.toString() !== this.document.uri.toString()) {
      return;
    }
    // Dirty state also changes without content changes (e.g. revert).
    this.postDirtyState();
    if (event.contentChanges.length === 0 || this.documentManager.isOwnEcho(this.document, this.id)) {
      return;
    }
    this.postDocument();
  }

  private enqueueMessage(raw: unknown): void {
    const message = parseWebviewMessage(raw);
    if (!message) {
      this.log.warn('Ignoring malformed webview message', raw);
      return;
    }
    this.messageQueue = this.messageQueue
      .then(() => this.handleMessage(message))
      .catch((error: unknown) => this.log.error(`Failed to handle webview message '${message.type}'`, error));
  }

  private async handleMessage(message: WebviewMessage): Promise<void> {
    switch (message.type) {
      case 'ready':
        this.postSettings();
        this.postDocument();
        this.postDirtyState(true);
        return;
      case 'rendered':
        this.hooks.onRendered(message.version);
        return;
      case 'error':
        this.log.error(`Webview error (${vscode.workspace.asRelativePath(this.document.uri)}): ${message.message}`);
        this.hooks.onWebviewError(message.message);
        return;
      case 'documentChanged':
        await this.applyWebviewEdit(message);
        return;
      case 'documentCommand':
        await this.runDocumentCommand(message.command);
        return;
      case 'openCompareFile':
        // Not awaited: the dialog must not hold back edits queued behind it.
        void this.openCompareFile();
        return;
    }
  }

  private async openCompareFile(): Promise<void> {
    const uri = await pickCompareFile(this.document.uri);
    if (!uri) {
      return;
    }
    try {
      const file = await readCompareFile(uri);
      this.post({ type: 'compareFile', ok: true, label: file.label, text: file.text });
    } catch (error) {
      this.log.warn(`Cannot read compare file ${uri.toString()}`, error);
      const message = error instanceof Error ? error.message : String(error);
      this.post({ type: 'compareFile', ok: false, message: `Cannot open file: ${message}` });
    }
  }

  private async applyWebviewEdit(message: Extract<WebviewMessage, { type: 'documentChanged' }>): Promise<void> {
    const result = await this.documentManager.replaceText(
      this.document,
      message.text,
      this.id,
      () => message.baseVersion < this.externalVersion,
    );
    switch (result) {
      case 'stale':
        this.log.info(
          `Dropped stale edit ${message.editId} (base v${message.baseVersion}, document changed at v${this.externalVersion})`,
        );
        break;
      case 'failed':
        this.log.warn(`VS Code rejected edit ${message.editId}; resyncing webview from the document`);
        this.postDocument();
        break;
      case 'closed':
        return;
      case 'applied':
      case 'unchanged':
        break;
    }
    this.post({
      type: 'editAck',
      editId: message.editId,
      applied: result === 'applied' || result === 'unchanged',
      version: this.document.version,
    });
  }

  private async runDocumentCommand(command: DocumentCommand): Promise<void> {
    switch (command) {
      case 'save':
        await this.document.save();
        return;
      case 'undo':
      case 'redo':
        // Act on the active editor; for a custom text editor VS Code routes
        // them to the TextDocument's undo stack.
        if (!this.panel.active) {
          this.log.warn(`Ignoring ${command} from an inactive DTJson Editor panel`);
          return;
        }
        await vscode.commands.executeCommand(command);
        return;
      case 'format':
      case 'minify':
        await this.reformat(command);
        return;
      case 'validate':
        this.postValidation();
        return;
      case 'copy':
        await vscode.env.clipboard.writeText(this.document.getText());
        this.post({ type: 'commandResult', command, ok: true, message: 'JSON copied to clipboard' });
        return;
      case 'refresh':
        this.postSettings();
        this.postDocument();
        this.postDirtyState(true);
        return;
    }
  }

  /**
   * Format/Minify on the TextDocument itself, computed inside the document
   * queue. The change is a host edit, so every webview (including this one)
   * receives it as `updateDocument`.
   */
  private async reformat(command: 'format' | 'minify'): Promise<void> {
    const indentation = command === 'minify' ? 0 : readEditorSettings(this.document.uri).indentation;
    let invalid = false;
    const result = await this.documentManager.rewriteText(this.document, `host:${command}`, (text) => {
      const reformatted = reformatJsonText(text, indentation);
      invalid = !reformatted.ok;
      return reformatted.ok ? reformatted.text : undefined;
    });
    if (invalid) {
      this.postValidation();
      this.post({ type: 'commandResult', command, ok: false, message: `Cannot ${command} invalid JSON` });
      return;
    }
    const ok = result === 'applied' || result === 'unchanged';
    const done = command === 'format' ? 'Formatted' : 'Minified';
    const message = !ok ? `Could not ${command} the document` : result === 'unchanged' ? `Already ${done.toLowerCase()}` : done;
    this.post({ type: 'commandResult', command, ok, message });
  }

  private postValidation(): void {
    const result = validateJson(this.document.getText());
    if (result.valid) {
      this.post({ type: 'validationResult', valid: true });
    } else {
      this.log.info(`Invalid JSON in ${vscode.workspace.asRelativePath(this.document.uri)}: ${describeJsonError(result.error)}`);
      this.post({ type: 'validationResult', valid: false, error: result.error });
    }
  }

  private postDirtyState(force = false): void {
    const isDirty = this.document.isDirty;
    if (force || isDirty !== this.postedDirty) {
      this.postedDirty = isDirty;
      this.post({ type: 'documentState', isDirty });
    }
  }

  private postDocument(): void {
    this.externalVersion = this.document.version;
    this.post({
      type: 'updateDocument',
      text: toLf(this.document.getText()),
      version: this.document.version,
    });
  }

  private postSettings(): void {
    this.post({ type: 'configure', settings: readEditorSettings(this.document.uri) });
  }

  private post(message: ExtensionMessage): void {
    // Resolves false while the webview is hidden/disposed; it re-requests state with 'ready'.
    this.panel.webview.postMessage(message).then(undefined, (error: unknown) => {
      this.log.error(`Failed to post '${message.type}' to webview`, error);
    });
  }
}
