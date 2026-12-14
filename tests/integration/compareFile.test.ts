import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { MAX_COMPARE_FILE_BYTES, readCompareFile } from '../../src/services/CompareFile';

suite('Compare file', () => {
  let dir: string;

  suiteSetup(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'json-editor-compare-'));
  });

  suiteTeardown(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('reads UTF-8 without BOM, LF-normalized, labelled with the file name', async () => {
    const file = path.join(dir, 'other.json');
    fs.writeFileSync(file, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('{\r\n  "city": "Hà Nội"\r\n}\r\n', 'utf8')]));
    const result = await readCompareFile(vscode.Uri.file(file));
    assert.deepEqual(result, { label: 'other.json', text: '{\n  "city": "Hà Nội"\n}\n' });
  });

  test('refuses files above the size limit', async () => {
    const file = path.join(dir, 'huge.json');
    fs.writeFileSync(file, '');
    fs.truncateSync(file, MAX_COMPARE_FILE_BYTES + 1);
    await assert.rejects(readCompareFile(vscode.Uri.file(file)), /too large/);
  });

  test('reports a missing file as an error', async () => {
    await assert.rejects(readCompareFile(vscode.Uri.file(path.join(dir, 'missing.json'))));
  });
});
