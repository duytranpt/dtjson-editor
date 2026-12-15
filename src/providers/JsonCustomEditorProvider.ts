import * as vscode from 'vscode';
import { EDITOR_VIEW_TYPE } from '../constants';
import { DocumentManager } from '../managers/DocumentManager';
import { WebviewSession } from '../managers/WebviewSession';
import type { EditorAction } from '../types/MessageTypes';
import { buildWebviewHtml } from '../utils/html';
import { createNonce } from '../utils/nonce';

/** Emitted when a webview confirms it rendered a document snapshot. */
export interface DocumentRenderedEvent {
  uri: vscode.Uri;
  version: number;
}

/** Emitted when a webview reports a runtime error. */
export interface WebviewErrorEvent {
  uri: vscode.Uri;
  message: string;
}

/**
 * Custom text editor for `.json` files.
 *
 * The VS Code TextDocument is the single source of truth. VS Code calls
 * `resolveCustomTextEditor` once per editor panel; each panel gets its own
 * WebviewSession, and all sessions share one DocumentManager so writes to the
 * same document are serialized.
 */
export class JsonCustomEditorProvider implements vscode.CustomTextEditorProvider {
  static register(context: vscode.ExtensionContext, log: vscode.LogOutputChannel): JsonCustomEditorProvider {
    const provider = new JsonCustomEditorProvider(context.extensionUri, log);
    context.subscriptions.push(
      provider.documentRendered,
      provider.webviewError,
      vscode.window.registerCustomEditorProvider(EDITOR_VIEW_TYPE, provider, {
        supportsMultipleEditorsPerDocument: true,
      }),
    );
    return provider;
  }

  private readonly webviewRoot: vscode.Uri;
  private readonly documentManager = new DocumentManager();
  private readonly sessions = new Set<WebviewSession>();
  private readonly documentRendered = new vscode.EventEmitter<DocumentRenderedEvent>();
  private readonly webviewError = new vscode.EventEmitter<WebviewErrorEvent>();

  /** Fires when a webview acknowledged rendering a document version (its UI is alive). */
  readonly onDidRenderDocument = this.documentRendered.event;
  /** Fires when a webview reports an unexpected runtime error. */
  readonly onDidReportWebviewError = this.webviewError.event;

  private constructor(
    extensionUri: vscode.Uri,
    private readonly log: vscode.LogOutputChannel,
  ) {
    this.webviewRoot = vscode.Uri.joinPath(extensionUri, 'dist', 'webview');
  }

  resolveCustomTextEditor(
    document: vscode.TextDocument,
    panel: vscode.WebviewPanel,
    _token: vscode.CancellationToken,
  ): void {
    panel.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.webviewRoot],
    };
    // Listen before setting html so the webview's first 'ready' cannot be missed.
    const session = new WebviewSession(document, panel, this.documentManager, this.log, {
      onRendered: (version) => this.documentRendered.fire({ uri: document.uri, version }),
      onWebviewError: (message) => this.webviewError.fire({ uri: document.uri, message }),
    });
    this.sessions.add(session);
    panel.onDidDispose(() => {
      this.sessions.delete(session);
      session.dispose();
    });
    panel.webview.html = this.renderHtml(panel.webview, document);
  }

  /**
   * Forwards a VS Code command (palette/keybinding) to the active DTJson Editor.
   * Returns false when no DTJson Editor is active.
   */
  invokeOnActiveEditor(action: EditorAction): boolean {
    for (const session of this.sessions) {
      if (session.isActive) {
        session.invokeAction(action);
        return true;
      }
    }
    return false;
  }

  private renderHtml(webview: vscode.Webview, document: vscode.TextDocument): string {
    const asset = (file: string): string => webview.asWebviewUri(vscode.Uri.joinPath(this.webviewRoot, file)).toString();
    return buildWebviewHtml({
      cspSource: webview.cspSource,
      nonce: createNonce(),
      scriptUri: asset('main.js'),
      styleUri: asset('main.css'),
      title: `DTJson Editor – ${vscode.workspace.asRelativePath(document.uri)}`,
    });
  }
}
