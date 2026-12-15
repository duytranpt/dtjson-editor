import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as vscode from 'vscode';
import type { JsonEditorExtensionApi } from '../../src/extension';
import { DocumentManager } from '../../src/managers/DocumentManager';
import { WebviewSession } from '../../src/managers/WebviewSession';
import type { ExtensionMessage } from '../../src/types/MessageTypes';

/**
 * Phase 5 scenarios (spec 13.2): multiple documents, save/revert, undo/redo
 * chains, external modifications (other editor, disk), close and reopen.
 */

const EXTENSION_ID = 'duytc.dtjson-editor';
const VIEW_TYPE = 'dtjsonEditor.editor';
const VALID = '{\n  "name": "John",\n  "age": 25\n}\n';

class FakePanel {
  private readonly incoming = new vscode.EventEmitter<unknown>();
  readonly sent: ExtensionMessage[] = [];
  active = true;
  readonly webview = {
    onDidReceiveMessage: this.incoming.event,
    postMessage: async (message: ExtensionMessage): Promise<boolean> => {
      this.sent.push(message);
      return true;
    },
  };
  receive(message: unknown): void {
    this.incoming.fire(message);
  }
  ofType<T extends ExtensionMessage['type']>(type: T): Extract<ExtensionMessage, { type: T }>[] {
    return this.sent.filter((message): message is Extract<ExtensionMessage, { type: T }> => message.type === type);
  }
  lastText(): string | undefined {
    return this.ofType('updateDocument').at(-1)?.text;
  }
}

async function waitUntil(predicate: () => boolean, label: string, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for: ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

suite('Stability (Phase 5)', () => {
  const log = vscode.window.createOutputChannel('DTJson Editor (stability tests)', { log: true });
  const disposables: vscode.Disposable[] = [];
  let documentManager: DocumentManager;
  let api: JsonEditorExtensionApi;
  let counter = 0;

  function workspaceUri(name: string): vscode.Uri {
    const folder = vscode.workspace.workspaceFolders?.[0];
    assert.ok(folder);
    return vscode.Uri.joinPath(folder.uri, name);
  }

  async function createDocument(content: string): Promise<vscode.TextDocument> {
    const uri = workspaceUri(`stability-${Date.now()}-${++counter}.json`);
    fs.writeFileSync(uri.fsPath, content);
    return vscode.workspace.openTextDocument(uri);
  }

  async function connect(document: vscode.TextDocument): Promise<FakePanel> {
    const panel = new FakePanel();
    disposables.push(
      new WebviewSession(document, panel as unknown as vscode.WebviewPanel, documentManager, log, {
        onRendered: () => undefined,
        onWebviewError: () => undefined,
      }),
    );
    panel.receive({ type: 'ready' });
    await waitUntil(() => panel.ofType('updateDocument').length > 0, 'initial document');
    return panel;
  }

  async function edit(panel: FakePanel, document: vscode.TextDocument, text: string): Promise<void> {
    const acks = panel.ofType('editAck').length;
    panel.receive({ type: 'documentChanged', editId: `e${acks + 1}`, text, baseVersion: document.version });
    await waitUntil(() => panel.ofType('editAck').length > acks, 'edit ack');
  }

  async function openInJsonEditor(uri: vscode.Uri): Promise<void> {
    const rendered = new Promise<void>((resolve) => {
      const subscription = api.onDidRenderDocument((event) => {
        if (event.uri.toString() === uri.toString()) {
          subscription.dispose();
          resolve();
        }
      });
    });
    await vscode.commands.executeCommand('vscode.openWith', uri, VIEW_TYPE);
    await rendered;
  }

  suiteSetup(async () => {
    const extension = vscode.extensions.getExtension<JsonEditorExtensionApi>(EXTENSION_ID);
    assert.ok(extension);
    api = await extension.activate();
  });

  setup(() => {
    documentManager = new DocumentManager();
  });

  teardown(async () => {
    for (const disposable of disposables.splice(0)) disposable.dispose();
    for (const document of vscode.workspace.textDocuments) {
      if (document.isDirty && document.uri.path.includes('/stability-')) await document.save();
    }
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
  });

  suiteTeardown(() => log.dispose());

  test('multiple documents stay isolated', async () => {
    const first = await createDocument(VALID);
    const second = await createDocument('{"other": true}\n');
    const firstPanel = await connect(first);
    const secondPanel = await connect(second);

    await edit(firstPanel, first, VALID.replace('John', 'Ann'));

    assert.equal(second.getText(), '{"other": true}\n');
    assert.equal(second.isDirty, false);
    assert.equal(secondPanel.ofType('updateDocument').length, 1, 'no update for an unrelated document');
    assert.equal(secondPanel.ofType('documentState').length, 1, 'no dirty-state change for an unrelated document');
  });

  test('undo/redo walk through several webview edits step by step', async () => {
    const document = await createDocument(VALID);
    await openInJsonEditor(document.uri);
    const panel = await connect(document);
    const steps = [VALID.replace('25', '26'), VALID.replace('25', '27'), VALID.replace('25', '28')];
    for (const text of steps) await edit(panel, document, text);

    for (const expected of [steps[1], steps[0], VALID]) {
      panel.receive({ type: 'documentCommand', command: 'undo' });
      await waitUntil(() => document.getText() === expected, `undo to ${expected}`);
      await waitUntil(() => panel.lastText() === expected, 'webview receives the undo');
    }
    panel.receive({ type: 'documentCommand', command: 'redo' });
    await waitUntil(() => document.getText() === steps[0], 'redo one step');
  });

  test('Format is a single undo step', async () => {
    const document = await createDocument('{"a":{"b":[1,2]}}');
    await openInJsonEditor(document.uri);
    const panel = await connect(document);
    panel.receive({ type: 'documentCommand', command: 'format' });
    await waitUntil(() => document.getText().includes('\n'), 'formatted');
    panel.receive({ type: 'documentCommand', command: 'undo' });
    await waitUntil(() => document.getText() === '{"a":{"b":[1,2]}}', 'format undone in one step');
  });

  test('undo in a normal text editor of the same file reaches the webview', async () => {
    const document = await createDocument(VALID);
    const panel = await connect(document);
    await vscode.window.showTextDocument(document);
    await edit(panel, document, VALID.replace('John', 'Jane'));

    await vscode.commands.executeCommand('undo');
    await waitUntil(() => document.getText() === VALID, 'text editor undo');
    await waitUntil(() => panel.lastText() === VALID, 'webview updated');
  });

  test('a change on disk is picked up and pushed to the webview', async () => {
    const document = await createDocument(VALID);
    const panel = await connect(document);
    const onDisk = VALID.replace('John', 'Disk');
    fs.writeFileSync(document.uri.fsPath, onDisk);
    await waitUntil(() => document.getText() === onDisk, 'VS Code reloads the file', 15_000);
    await waitUntil(() => panel.lastText() === onDisk, 'webview updated from disk');
    assert.equal(document.isDirty, false);
  });

  test('revert discards webview edits and resyncs the webview', async () => {
    const document = await createDocument(VALID);
    await openInJsonEditor(document.uri);
    const panel = await connect(document);
    await edit(panel, document, '{"unsaved": true}\n');
    await waitUntil(() => panel.ofType('documentState').at(-1)?.isDirty === true, 'dirty');

    await vscode.commands.executeCommand('workbench.action.files.revert');
    await waitUntil(() => document.getText() === VALID, 'reverted');
    await waitUntil(() => panel.lastText() === VALID && panel.ofType('documentState').at(-1)?.isDirty === false, 'webview resynced');
  });

  test('saved content survives closing and reopening the editor', async () => {
    const document = await createDocument(VALID);
    await openInJsonEditor(document.uri);
    const panel = await connect(document);
    const saved = VALID.replace('John', 'Persisted');
    await edit(panel, document, saved);
    panel.receive({ type: 'documentCommand', command: 'save' });
    await waitUntil(() => !document.isDirty, 'saved');

    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    assert.equal(fs.readFileSync(document.uri.fsPath, 'utf8'), saved);
    await openInJsonEditor(document.uri);
    const reopened = await vscode.workspace.openTextDocument(document.uri);
    assert.equal(reopened.getText(), saved);
  });

  test('a closed session no longer reacts to document changes', async () => {
    const document = await createDocument(VALID);
    const panel = await connect(document);
    disposables.pop()?.dispose();
    const before = panel.sent.length;

    const change = new vscode.WorkspaceEdit();
    change.insert(document.uri, new vscode.Position(0, 1), ' ');
    assert.ok(await vscode.workspace.applyEdit(change));
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.equal(panel.sent.length, before, 'disposed session must not post');
  });

  test('a large document (≈ 12 MB) opens in the DTJson Editor and syncs an edit', async function () {
    this.timeout(60_000);
    const users = Array.from({ length: 60_000 }, (_, i) => ({ id: i, name: `User ${i}`, tags: ['a', 'b'], address: { city: 'Hanoi', zip: `${10000 + i}` }, active: i % 2 === 0, note: 'x'.repeat(100) }));
    const text = `${JSON.stringify({ data: users }, null, 2)}\n`;
    assert.ok(text.length > 10 * 1024 * 1024, `fixture is ${text.length} chars`);
    const document = await createDocument(text);

    const started = Date.now();
    await openInJsonEditor(document.uri);
    const openMs = Date.now() - started;
    const panel = await connect(document);

    const editStarted = Date.now();
    await edit(panel, document, text.replace('"User 30000"', '"Edited"'));
    const editMs = Date.now() - editStarted;
    assert.ok(document.getText().includes('"Edited"'));
    console.log(`      large document: ${(text.length / 1048576).toFixed(1)} MB, open+render ${openMs} ms, host edit ${editMs} ms`);
  });
});
