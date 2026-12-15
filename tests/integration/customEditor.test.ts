import * as assert from 'node:assert/strict';
import * as vscode from 'vscode';
import type { DocumentRenderedEvent, WebviewErrorEvent } from '../../src/providers/JsonCustomEditorProvider';
import type { JsonEditorExtensionApi } from '../../src/extension';

const EXTENSION_ID = 'duytc.dtjson-editor';
const VIEW_TYPE = 'dtjsonEditor.editor';

function workspaceUri(file: string): vscode.Uri {
  const folder = vscode.workspace.workspaceFolders?.[0];
  assert.ok(folder, 'test workspace folder missing');
  return vscode.Uri.joinPath(folder.uri, file);
}

function customEditorTabs(): vscode.TabInputCustom[] {
  return vscode.window.tabGroups.all
    .flatMap((group) => group.tabs)
    .map((tab) => tab.input)
    .filter((input): input is vscode.TabInputCustom => input instanceof vscode.TabInputCustom && input.viewType === VIEW_TYPE);
}

async function waitFor(predicate: () => boolean, label: string, timeoutMs = 10_000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error(`Timed out waiting for: ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/** Resolves when the webview for `uri` confirmed rendering `version` (or any version if omitted). */
async function waitForAsync(predicate: () => Promise<boolean>, label: string, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await predicate())) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for: ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

function waitForRender(api: JsonEditorExtensionApi, uri: vscode.Uri, version?: number): Promise<DocumentRenderedEvent> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      subscription.dispose();
      reject(new Error(`Webview never rendered ${uri.path}@${version ?? 'any'}`));
    }, 15_000);
    const subscription = api.onDidRenderDocument((event) => {
      if (event.uri.toString() === uri.toString() && (version === undefined || event.version === version)) {
        clearTimeout(timer);
        subscription.dispose();
        resolve(event);
      }
    });
  });
}

suite('JSON custom editor', () => {
  let api: JsonEditorExtensionApi;
  let errorSubscription: vscode.Disposable;
  const webviewErrors: WebviewErrorEvent[] = [];

  suiteSetup(async () => {
    const extension = vscode.extensions.getExtension<JsonEditorExtensionApi>(EXTENSION_ID);
    assert.ok(extension, `${EXTENSION_ID} not found`);
    api = await extension.activate();
    errorSubscription = api.onDidReportWebviewError((event) => webviewErrors.push(event));
  });

  suiteTeardown(() => errorSubscription.dispose());

  teardown(async () => {
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    // Any uncaught webview error (CSP violation, library mount failure, …) fails the test that caused it.
    const errors = webviewErrors.splice(0);
    assert.deepEqual(errors.map((error) => error.message), [], 'webview reported errors');
  });

  test('runs the build under test (the packaged one when JSON_EDITOR_EXTENSION_PATH is set)', () => {
    const extension = vscode.extensions.getExtension(EXTENSION_ID);
    assert.ok(extension?.isActive, 'extension not active');
    const expected = process.env['JSON_EDITOR_EXTENSION_PATH'];
    if (expected) assert.equal(extension.extensionPath, expected);
  });

  test('registers every command contributed in package.json', async () => {
    const contributed = (vscode.extensions.getExtension(EXTENSION_ID)?.packageJSON as {
      contributes: { commands: Array<{ command: string }> };
    }).contributes.commands.map((entry) => entry.command);
    const registered = new Set(await vscode.commands.getCommands(true));
    assert.ok(contributed.includes('dtjsonEditor.toggleCompare'));
    assert.deepEqual(contributed.filter((command) => !registered.has(command)), []);
  });

  test('opens a URI (Explorer context menu) and renders both panels', async () => {
    const uri = workspaceUri('nested.json');
    const delivered = waitForRender(api, uri);
    await vscode.commands.executeCommand('dtjsonEditor.open', uri);

    await waitFor(() => customEditorTabs().some((tab) => tab.uri.toString() === uri.toString()), 'custom editor tab');
    const event = await delivered;
    const document = await vscode.workspace.openTextDocument(uri);
    assert.equal(event.version, document.version);
  });

  test('opens the active text editor (Command Palette, no argument)', async () => {
    const uri = workspaceUri('simple.json');
    await vscode.window.showTextDocument(uri);
    const delivered = waitForRender(api, uri);

    await vscode.commands.executeCommand('dtjsonEditor.open');

    await waitFor(() => customEditorTabs().some((tab) => tab.uri.toString() === uri.toString()), 'custom editor tab');
    await delivered;
  });

  test('opens every selected JSON file (multi-select) and loads each when revealed', async () => {
    const uris = [workspaceUri('simple.json'), workspaceUri('special.json')];

    await vscode.commands.executeCommand('dtjsonEditor.open', uris[0], uris);

    const isOpen = (uri: vscode.Uri): boolean => customEditorTabs().some((tab) => tab.uri.toString() === uri.toString());
    await waitFor(() => uris.every(isOpen), 'all selected files opened');

    // Background webviews are not loaded until shown (no retainContextWhenHidden).
    // Revealing a hidden tab must reload the webview and re-deliver the document.
    for (const uri of uris) {
      const delivered = waitForRender(api, uri);
      await vscode.commands.executeCommand('vscode.openWith', uri, VIEW_TYPE);
      await delivered;
    }
  });

  test('renders a document with invalid JSON without webview errors', async () => {
    const uri = workspaceUri('invalid.json');
    const rendered = waitForRender(api, uri);
    await vscode.commands.executeCommand('dtjsonEditor.open', uri);
    await rendered;
  });

  test('renders two editors on the same document independently', async () => {
    const uri = workspaceUri('nested.json');
    const first = waitForRender(api, uri);
    await vscode.commands.executeCommand('dtjsonEditor.open', uri);
    await first;

    const second = waitForRender(api, uri);
    await vscode.commands.executeCommand('vscode.openWith', uri, VIEW_TYPE, vscode.ViewColumn.Two);
    await second;
    assert.equal(customEditorTabs().filter((tab) => tab.uri.toString() === uri.toString()).length, 2);
  });

  test('palette commands Format/Minify run end to end through the real webview', async () => {
    const uri = workspaceUri('special.json');
    const rendered = waitForRender(api, uri);
    await vscode.commands.executeCommand('dtjsonEditor.open', uri);
    await rendered;
    const document = await vscode.workspace.openTextDocument(uri);
    const original = document.getText();

    await vscode.commands.executeCommand('dtjsonEditor.minify');
    await waitFor(() => !document.getText().includes('\n  '), 'document minified');
    assert.deepEqual(JSON.parse(document.getText()), JSON.parse(original), 'minify must not change any value');

    // The webview renders the host's change and acknowledges it.
    const reformatted = waitForRender(api, uri, document.version + 1);
    await vscode.commands.executeCommand('dtjsonEditor.format');
    await waitFor(() => document.getText() === original, 'document formatted back to the original');
    await reformatted;
    await document.save();
  });

  test('Toggle Compare opens and closes the compare panel in the real webview', async () => {
    const uri = workspaceUri('nested.json');
    const rendered = waitForRender(api, uri);
    await vscode.commands.executeCommand('dtjsonEditor.open', uri);
    await rendered;
    const document = await vscode.workspace.openTextDocument(uri);

    // Opening creates the merge view (CodeMirror styles under the webview CSP).
    await vscode.commands.executeCommand('dtjsonEditor.toggleCompare');
    // Messages reach the webview in order: once a later change is rendered,
    // the toggle has been handled, and any failure was reported (teardown).
    const edit = new vscode.WorkspaceEdit();
    edit.insert(uri, new vscode.Position(0, 0), ' ');
    const afterEdit = waitForRender(api, uri, document.version + 1);
    await vscode.workspace.applyEdit(edit);
    await afterEdit;

    await vscode.commands.executeCommand('dtjsonEditor.toggleCompare');
    await vscode.commands.executeCommand('undo');
    await waitFor(() => !document.isDirty, 'edit undone');
  });

  test('view commands (copy, modes, expand/collapse, search, refresh) run through the real webview', async () => {
    const uri = workspaceUri('nested.json');
    const rendered = waitForRender(api, uri);
    await vscode.commands.executeCommand('dtjsonEditor.open', uri);
    await rendered;
    const document = await vscode.workspace.openTextDocument(uri);

    await vscode.env.clipboard.writeText('');
    await vscode.commands.executeCommand('dtjsonEditor.copy');
    await waitForAsync(async () => (await vscode.env.clipboard.readText()) === document.getText(), 'document copied');

    for (const command of ['showText', 'collapseAll', 'showText', 'expandAll', 'search', 'showTree', 'showText']) {
      await vscode.commands.executeCommand(`dtjsonEditor.${command}`);
    }
    // Refresh re-renders from the document; the render proves the webview handled
    // everything before it (messages are ordered), and failures fail in teardown.
    const refreshed = waitForRender(api, uri);
    await vscode.commands.executeCommand('dtjsonEditor.refresh');
    await refreshed;
  });

  test('does not open non-JSON files', async () => {
    await vscode.commands.executeCommand('dtjsonEditor.open', workspaceUri('notes.txt'));
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.equal(customEditorTabs().length, 0);
  });

  test('keeps the default text editor as the default for .json', async () => {
    const uri = workspaceUri('simple.json');
    await vscode.commands.executeCommand('vscode.open', uri);
    const active = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
    assert.ok(active instanceof vscode.TabInputText, 'expected the built-in text editor');
    assert.equal(customEditorTabs().length, 0);
  });

  test('pushes external TextDocument changes to the webview', async () => {
    const uri = workspaceUri('simple.json');
    const initial = waitForRender(api, uri);
    await vscode.commands.executeCommand('dtjsonEditor.open', uri);
    await initial;

    const document = await vscode.workspace.openTextDocument(uri);
    const edit = new vscode.WorkspaceEdit();
    edit.insert(uri, new vscode.Position(0, 1), '\n  "phase": 1,');
    const updated = waitForRender(api, uri, document.version + 1);
    assert.ok(await vscode.workspace.applyEdit(edit));

    const event = await updated;
    assert.equal(event.version, document.version);
    assert.ok(document.getText().includes('"phase": 1'));
    await document.save();
  });
});
