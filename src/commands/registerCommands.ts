import * as vscode from 'vscode';
import { COMMAND_FORMAT, COMMAND_MINIFY, COMMAND_OPEN, COMMAND_VALIDATE } from '../constants';
import type { JsonCustomEditorProvider } from '../providers/JsonCustomEditorProvider';
import type { EditorAction } from '../types/MessageTypes';
import { openJsonEditor } from './openJsonEditor';

export function registerCommands(provider: JsonCustomEditorProvider): vscode.Disposable[] {
  // Editor commands go through the webview so pending (debounced) edits are
  // flushed before the host acts on the document.
  const forward = (action: EditorAction) => (): void => {
    if (!provider.invokeOnActiveEditor(action)) {
      void vscode.window.showInformationMessage('JSON Editor: open a JSON file in the JSON Editor first.');
    }
  };
  return [
    vscode.commands.registerCommand(COMMAND_OPEN, openJsonEditor),
    vscode.commands.registerCommand(COMMAND_FORMAT, forward('format')),
    vscode.commands.registerCommand(COMMAND_MINIFY, forward('minify')),
    vscode.commands.registerCommand(COMMAND_VALIDATE, forward('validate')),
  ];
}
