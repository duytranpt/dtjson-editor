import * as vscode from 'vscode';
import { EDITOR_VIEW_TYPE } from '../constants';
import { isJsonPath } from '../utils/jsonFile';

/**
 * `dtjsonEditor.open`
 *
 * - From the Explorer context menu VS Code passes `(clickedUri, selectedUris)`;
 *   every selected `.json` file is opened.
 * - From the Command Palette no argument is passed; the active tab (text or
 *   custom editor) is used.
 */
export async function openJsonEditor(clickedUri?: vscode.Uri, selectedUris?: vscode.Uri[]): Promise<void> {
  const candidates = resolveCandidateUris(clickedUri, selectedUris);
  if (candidates.length === 0) {
    void vscode.window.showErrorMessage('DTJson Editor: no active JSON file to open.');
    return;
  }

  const jsonUris = candidates.filter((uri) => isJsonPath(uri.path));
  const rejected = candidates.length - jsonUris.length;
  if (rejected > 0) {
    void vscode.window.showWarningMessage(
      `DTJson Editor: skipped ${rejected} file(s) that are not .json files.`,
    );
  }

  for (const uri of jsonUris) {
    await vscode.commands.executeCommand('vscode.openWith', uri, EDITOR_VIEW_TYPE);
  }
}

function resolveCandidateUris(clickedUri?: vscode.Uri, selectedUris?: vscode.Uri[]): vscode.Uri[] {
  if (selectedUris && selectedUris.length > 0) {
    return selectedUris;
  }
  if (clickedUri instanceof vscode.Uri) {
    return [clickedUri];
  }
  const activeUri = getActiveTabUri() ?? vscode.window.activeTextEditor?.document.uri;
  return activeUri ? [activeUri] : [];
}

function getActiveTabUri(): vscode.Uri | undefined {
  const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  if (input instanceof vscode.TabInputText || input instanceof vscode.TabInputCustom) {
    return input.uri;
  }
  return undefined;
}
