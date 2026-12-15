import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as vscode from 'vscode';
import { DocumentManager } from '../../src/managers/DocumentManager';
import { WebviewSession } from '../../src/managers/WebviewSession';
import type { ExtensionMessage } from '../../src/types/MessageTypes';

const VIEW_TYPE = 'dtjsonEditor.editor';
const VALID = '{\n  "name": "John",\n  "age": 25\n}\n';
const INVALID = '{\n  "name": "John",\n  "age":\n}\n';

/** Stands in for a webview panel: messages "from the webview" are fired by the test. */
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

  async waitFor<T extends ExtensionMessage['type']>(
    type: T,
    predicate: (message: Extract<ExtensionMessage, { type: T }>) => boolean = () => true,
  ): Promise<Extract<ExtensionMessage, { type: T }>> {
    const deadline = Date.now() + 10_000;
    for (;;) {
      const match = this.ofType(type).find(predicate);
      if (match) return match;
      if (Date.now() > deadline) throw new Error(`Timed out waiting for '${type}'`);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }
}

async function waitUntil(predicate: () => boolean, label: string): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for: ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

suite('Synchronization (Extension Host side)', () => {
  const log = vscode.window.createOutputChannel('DTJson Editor (tests)', { log: true });
  const disposables: vscode.Disposable[] = [];
  let documentManager: DocumentManager;
  let fileCounter = 0;

  async function createDocument(content: string): Promise<vscode.TextDocument> {
    const folder = vscode.workspace.workspaceFolders?.[0];
    assert.ok(folder);
    const uri = vscode.Uri.joinPath(folder.uri, `sync-${Date.now()}-${++fileCounter}.json`);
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
    await panel.waitFor('updateDocument');
    return panel;
  }

  setup(() => {
    documentManager = new DocumentManager();
  });

  teardown(async () => {
    for (const disposable of disposables.splice(0)) disposable.dispose();
    // Leave no dirty documents behind (closing a dirty editor would open a dialog).
    for (const document of vscode.workspace.textDocuments) {
      if (document.isDirty && document.uri.path.includes('/sync-')) await document.save();
    }
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
  });

  suiteTeardown(() => log.dispose());

  test('sends settings and the LF-normalized document on ready', async () => {
    const document = await createDocument(VALID);
    const panel = await connect(document);
    assert.deepEqual(panel.ofType('configure')[0]?.settings, {
      indentation: 2,
      syncDebounceMs: 300,
      showStatusBar: true,
      defaultMode: 'tree',
      autoExpandTree: false,
      maxAutoExpandDepth: 2,
    });
    assert.deepEqual(panel.ofType('updateDocument')[0], {
      type: 'updateDocument',
      text: VALID,
      version: document.version,
    });
  });

  test('applies a webview edit as a minimal change, without echoing it back', async () => {
    const document = await createDocument(VALID);
    const origin = await connect(document);
    const other = await connect(document);
    const changes: vscode.TextDocumentContentChangeEvent[] = [];
    disposables.push(vscode.workspace.onDidChangeTextDocument((event) => event.document === document && changes.push(...event.contentChanges)));

    const edited = VALID.replace('25', '26');
    origin.receive({ type: 'documentChanged', editId: 'e1', text: edited, baseVersion: document.version });
    const ack = await origin.waitFor('editAck');

    assert.equal(document.getText(), edited);
    assert.ok(document.isDirty, 'document should be dirty');
    assert.deepEqual(ack, { type: 'editAck', editId: 'e1', applied: true, version: document.version });
    assert.deepEqual(
      changes.map((change) => [change.text, change.rangeLength]),
      [['6', 1]],
      'only the changed character is replaced',
    );
    assert.equal(origin.ofType('updateDocument').length, 1, 'origin must not receive its own echo');
    const forwarded = await other.waitFor('updateDocument', (message) => message.text === edited);
    assert.equal(forwarded.version, document.version);
  });

  test('writes invalid JSON exactly as typed', async () => {
    const document = await createDocument(VALID);
    const panel = await connect(document);
    panel.receive({ type: 'documentChanged', editId: 'e1', text: INVALID, baseVersion: document.version });
    assert.equal((await panel.waitFor('editAck')).applied, true);
    assert.equal(document.getText(), INVALID);
  });

  test('does not write when the text is unchanged', async () => {
    const document = await createDocument(VALID);
    const panel = await connect(document);
    const version = document.version;
    panel.receive({ type: 'documentChanged', editId: 'e1', text: VALID, baseVersion: version });
    const ack = await panel.waitFor('editAck');
    assert.deepEqual([ack.applied, ack.version, document.version, document.isDirty], [true, version, version, false]);
  });

  test('rejects a stale edit made before an external change', async () => {
    const document = await createDocument(VALID);
    const panel = await connect(document);
    const baseVersion = document.version;

    const external = new vscode.WorkspaceEdit();
    external.replace(document.uri, new vscode.Range(1, 11, 1, 15), '"Jane"');
    assert.ok(await vscode.workspace.applyEdit(external));
    const externalText = document.getText();
    await panel.waitFor('updateDocument', (message) => message.text === externalText);

    panel.receive({ type: 'documentChanged', editId: 'late', text: VALID.replace('25', '99'), baseVersion });
    const ack = await panel.waitFor('editAck');
    assert.equal(ack.applied, false);
    assert.equal(document.getText(), externalText, 'the external change must survive');
  });

  test('accepts pipelined edits from the same webview', async () => {
    const document = await createDocument(VALID);
    const panel = await connect(document);
    const baseVersion = document.version;
    panel.receive({ type: 'documentChanged', editId: 'e1', text: VALID.replace('25', '26'), baseVersion });
    panel.receive({ type: 'documentChanged', editId: 'e2', text: VALID.replace('25', '27'), baseVersion });
    await panel.waitFor('editAck', (ack) => ack.editId === 'e2');
    assert.deepEqual(panel.ofType('editAck').map((ack) => ack.applied), [true, true]);
    assert.equal(document.getText(), VALID.replace('25', '27'));
  });

  test('serializes conflicting edits from two webviews: the later stale one is rejected', async () => {
    const document = await createDocument(VALID);
    const first = await connect(document);
    const second = await connect(document);
    const baseVersion = document.version;

    first.receive({ type: 'documentChanged', editId: 'a', text: VALID.replace('John', 'Ann'), baseVersion });
    second.receive({ type: 'documentChanged', editId: 'b', text: VALID.replace('John', 'Bob'), baseVersion });
    const [ackA, ackB] = await Promise.all([first.waitFor('editAck'), second.waitFor('editAck')]);

    assert.equal(ackA.applied, true);
    assert.equal(ackB.applied, false);
    assert.equal(document.getText(), VALID.replace('John', 'Ann'));
    await second.waitFor('updateDocument', (message) => message.text === VALID.replace('John', 'Ann'));
  });

  test('keeps CRLF line endings when the webview sends LF text', async () => {
    const document = await createDocument(VALID.replace(/\n/g, '\r\n'));
    assert.equal(document.eol, vscode.EndOfLine.CRLF);
    const panel = await connect(document);
    assert.equal(panel.ofType('updateDocument')[0]?.text, VALID, 'webview receives LF');

    panel.receive({ type: 'documentChanged', editId: 'e1', text: VALID.replace('25', '26'), baseVersion: document.version });
    await panel.waitFor('editAck');
    assert.equal(document.getText(), VALID.replace('25', '26').replace(/\n/g, '\r\n'));
  });

  test('routes undo/redo to the TextDocument, after the pending edit', async () => {
    const document = await createDocument(VALID);
    await vscode.commands.executeCommand('vscode.openWith', document.uri, VIEW_TYPE);
    await waitUntil(() => {
      const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
      return input instanceof vscode.TabInputCustom && input.uri.toString() === document.uri.toString();
    }, 'custom editor active');
    const panel = await connect(document);
    const edited = VALID.replace('25', '26');

    // Sent back to back, like the webview does on Cmd+Z with a pending debounce.
    panel.receive({ type: 'documentChanged', editId: 'e1', text: edited, baseVersion: document.version });
    panel.receive({ type: 'documentCommand', command: 'undo' });
    await waitUntil(() => panel.ofType('editAck').length === 1 && document.getText() === VALID, 'edit applied then undone');
    await panel.waitFor('updateDocument', (message) => message.text === VALID);

    panel.receive({ type: 'documentCommand', command: 'redo' });
    await waitUntil(() => document.getText() === edited, 'redo');
    await panel.waitFor('updateDocument', (message) => message.text === edited);
  });

  test('saves through VS Code after the pending edit', async () => {
    const document = await createDocument(VALID);
    const panel = await connect(document);
    const edited = VALID.replace('John', 'Saved');
    panel.receive({ type: 'documentChanged', editId: 'e1', text: edited, baseVersion: document.version });
    panel.receive({ type: 'documentCommand', command: 'save' });
    await waitUntil(() => !document.isDirty && document.getText() === edited, 'saved');
    assert.equal(fs.readFileSync(document.uri.fsPath, 'utf8'), edited);
  });

  test('pushes new settings when the configuration changes', async () => {
    const document = await createDocument(VALID);
    const panel = await connect(document);
    const config = vscode.workspace.getConfiguration('dtjsonEditor');
    await config.update('indentation', 4, vscode.ConfigurationTarget.Workspace);
    try {
      await panel.waitFor('configure', (message) => message.settings.indentation === 4);
    } finally {
      await config.update('indentation', undefined, vscode.ConfigurationTarget.Workspace);
    }
  });

  test('Format rewrites the document with the configured indentation, as one undoable edit', async () => {
    const document = await createDocument('{"user":{"name":"John","tags":["a","b"]},"n":1.5}\n');
    const panel = await connect(document);
    panel.receive({ type: 'documentCommand', command: 'format' });
    const result = await panel.waitFor('commandResult');
    assert.deepEqual(result, { type: 'commandResult', command: 'format', ok: true, message: 'Formatted' });
    const expected = '{\n  "user": {\n    "name": "John",\n    "tags": [\n      "a",\n      "b"\n    ]\n  },\n  "n": 1.5\n}\n';
    assert.equal(document.getText(), expected);
    // A host edit is not an echo of this webview, so the webview must receive it.
    await panel.waitFor('updateDocument', (message) => message.text === expected);
  });

  test('Minify compacts the document and reports when nothing changes', async () => {
    const document = await createDocument('{\n  "a": [ 1, 2 ],\n  "b": "x y"\n}');
    const panel = await connect(document);
    panel.receive({ type: 'documentCommand', command: 'minify' });
    await panel.waitFor('commandResult');
    assert.equal(document.getText(), '{"a":[1,2],"b":"x y"}');

    panel.receive({ type: 'documentCommand', command: 'minify' });
    await panel.waitFor('commandResult', (result) => result.message === 'Already minified');
  });

  test('Format/Minify refuse invalid JSON, leave the text untouched and report the error', async () => {
    const document = await createDocument(INVALID);
    const panel = await connect(document);
    panel.receive({ type: 'documentCommand', command: 'format' });
    const result = await panel.waitFor('commandResult');
    assert.deepEqual([result.ok, result.message], [false, 'Cannot format invalid JSON']);
    const validation = await panel.waitFor('validationResult');
    assert.deepEqual(validation, {
      type: 'validationResult',
      valid: false,
      error: { message: "Unexpected '}'", line: 4, column: 1, position: 29 },
    });
    assert.equal(document.getText(), INVALID);
    assert.equal(document.isDirty, false);
  });

  test('Format applies to text that is still pending in the webview', async () => {
    const document = await createDocument(VALID);
    const panel = await connect(document);
    // Webview flushes the pending edit right before the command.
    panel.receive({ type: 'documentChanged', editId: 'e1', text: '{"late":true}', baseVersion: document.version });
    panel.receive({ type: 'documentCommand', command: 'format' });
    await panel.waitFor('commandResult');
    assert.equal(document.getText(), '{\n  "late": true\n}');
  });

  test('Validate reports the state of the document text', async () => {
    const document = await createDocument(VALID);
    const panel = await connect(document);
    panel.receive({ type: 'documentCommand', command: 'validate' });
    assert.deepEqual(await panel.waitFor('validationResult'), { type: 'validationResult', valid: true });
  });

  test('Copy JSON puts the exact document text on the clipboard', async () => {
    const document = await createDocument(VALID.replace(/\n/g, '\r\n'));
    const panel = await connect(document);
    await vscode.env.clipboard.writeText('');
    panel.receive({ type: 'documentCommand', command: 'copy' });
    await panel.waitFor('commandResult', (result) => result.command === 'copy' && result.ok);
    assert.equal(await vscode.env.clipboard.readText(), document.getText());
  });

  test('Refresh re-sends settings, document and dirty state', async () => {
    const document = await createDocument(VALID);
    const panel = await connect(document);
    const before = panel.sent.length;
    panel.receive({ type: 'documentCommand', command: 'refresh' });
    await waitUntil(() => panel.sent.length >= before + 3, 'refresh messages');
    assert.deepEqual(
      panel.sent.slice(before).map((message) => message.type),
      ['configure', 'updateDocument', 'documentState'],
    );
  });

  test('reports dirty state changes (edit -> Modified, save -> Saved)', async () => {
    const document = await createDocument(VALID);
    const panel = await connect(document);
    assert.deepEqual(panel.ofType('documentState').at(-1), { type: 'documentState', isDirty: false });

    panel.receive({ type: 'documentChanged', editId: 'e1', text: '{}', baseVersion: document.version });
    await panel.waitFor('documentState', (message) => message.isDirty);
    panel.receive({ type: 'documentCommand', command: 'save' });
    await waitUntil(() => panel.ofType('documentState').at(-1)?.isDirty === false, 'saved state');
  });

  test('ignores malformed webview messages', async () => {
    const document = await createDocument(VALID);
    const panel = await connect(document);
    panel.receive({ type: 'documentChanged', editId: 'e1', text: 42, baseVersion: 1 });
    panel.receive({ type: 'documentCommand', command: 'workbench.action.quit' });
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.equal(panel.ofType('editAck').length, 0);
    assert.equal(document.getText(), VALID);
  });
});
