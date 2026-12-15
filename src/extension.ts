import * as vscode from 'vscode';
import { registerCommands } from './commands/registerCommands';
import {
  type DocumentRenderedEvent,
  JsonCustomEditorProvider,
  type WebviewErrorEvent,
} from './providers/JsonCustomEditorProvider';

/** Public API returned from `activate`, used by integration tests. */
export interface JsonEditorExtensionApi {
  onDidRenderDocument: vscode.Event<DocumentRenderedEvent>;
  onDidReportWebviewError: vscode.Event<WebviewErrorEvent>;
}

export function activate(context: vscode.ExtensionContext): JsonEditorExtensionApi {
  const log = vscode.window.createOutputChannel('DTJson Editor', { log: true });
  const provider = JsonCustomEditorProvider.register(context, log);
  context.subscriptions.push(log, ...registerCommands(provider));
  return {
    onDidRenderDocument: provider.onDidRenderDocument,
    onDidReportWebviewError: provider.onDidReportWebviewError,
  };
}

export function deactivate(): void {
  // All resources are disposed through context.subscriptions.
}
