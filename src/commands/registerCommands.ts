import * as vscode from 'vscode';
import {
  COMMAND_COLLAPSE_ALL,
  COMMAND_COPY,
  COMMAND_EXPAND_ALL,
  COMMAND_FORMAT,
  COMMAND_MINIFY,
  COMMAND_OPEN,
  COMMAND_REFRESH,
  COMMAND_SEARCH,
  COMMAND_SHOW_TEXT,
  COMMAND_SHOW_TREE,
  COMMAND_TOGGLE_COMPARE,
  COMMAND_VALIDATE,
} from '../constants';
import type { JsonCustomEditorProvider } from '../providers/JsonCustomEditorProvider';
import type { EditorAction } from '../types/MessageTypes';
import { openJsonEditor } from './openJsonEditor';

/** Commands that run a toolbar action in the active DTJson Editor (bindable in Keyboard Shortcuts). */
const EDITOR_COMMANDS: ReadonlyArray<readonly [command: string, action: EditorAction]> = [
  [COMMAND_FORMAT, 'format'],
  [COMMAND_MINIFY, 'minify'],
  [COMMAND_VALIDATE, 'validate'],
  [COMMAND_TOGGLE_COMPARE, 'toggleCompare'],
  [COMMAND_EXPAND_ALL, 'expandAll'],
  [COMMAND_COLLAPSE_ALL, 'collapseAll'],
  [COMMAND_COPY, 'copy'],
  [COMMAND_SEARCH, 'search'],
  [COMMAND_REFRESH, 'refresh'],
  [COMMAND_SHOW_TEXT, 'showText'],
  [COMMAND_SHOW_TREE, 'showTree'],
];

export function registerCommands(provider: JsonCustomEditorProvider): vscode.Disposable[] {
  // Editor commands go through the webview so pending (debounced) edits are
  // flushed before the host acts on the document.
  const forward = (action: EditorAction) => (): void => {
    if (!provider.invokeOnActiveEditor(action)) {
      void vscode.window.showInformationMessage('DTJson Editor: open a JSON file in the DTJson Editor first.');
    }
  };
  return [
    vscode.commands.registerCommand(COMMAND_OPEN, openJsonEditor),
    ...EDITOR_COMMANDS.map(([command, action]) => vscode.commands.registerCommand(command, forward(action))),
  ];
}
