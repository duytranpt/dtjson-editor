import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { downloadAndUnzipVSCode, runTests } from '@vscode/test-electron';

async function main(): Promise<void> {
  // Compiled to out/tests/integration/runTests.js -> repo root is three levels up.
  const repoRoot = path.resolve(__dirname, '../../..');
  // Tests mutate and save documents, so run against a throwaway copy of the fixtures.
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'json-editor-it-'));
  fs.cpSync(path.join(repoRoot, 'tests/fixtures/workspace'), workspace, { recursive: true });

  try {
    await runTests({
      vscodeExecutablePath: resolveExecutable(await downloadAndUnzipVSCode()),
      // JSON_EDITOR_EXTENSION_PATH runs the suite against a packaged build
      // (an unpacked or installed .vsix) instead of the working tree.
      extensionDevelopmentPath: process.env['JSON_EDITOR_EXTENSION_PATH'] ?? repoRoot,
      extensionTestsPath: path.resolve(__dirname, 'suite/index'),
      // Without --skip-welcome a fresh test profile opens the Welcome page, which can
      // become the active editor and swallow the `undo`/`redo` commands under test.
      launchArgs: [workspace, '--disable-extensions', '--disable-workspace-trust', '--skip-welcome', '--skip-release-notes'],
      extensionTestsEnv: {
        MOCHA_GREP: process.env['MOCHA_GREP'],
        JSON_EDITOR_EXTENSION_PATH: process.env['JSON_EDITOR_EXTENSION_PATH'],
      },
    });
  } finally {
    fs.rmSync(workspace, { recursive: true, force: true });
  }
}

/**
 * VS Code >= 1.150 renamed the macOS binary `Contents/MacOS/Electron` -> `Code`,
 * but @vscode/test-electron 2.x (last line supporting Node 20) still returns
 * the old path. Fall back to the sibling binary when the reported one is missing.
 */
function resolveExecutable(reportedPath: string): string {
  if (fs.existsSync(reportedPath)) {
    return reportedPath;
  }
  const renamed = path.join(path.dirname(reportedPath), 'Code');
  if (fs.existsSync(renamed)) {
    return renamed;
  }
  throw new Error(`VS Code executable not found at ${reportedPath} or ${renamed}`);
}

main().catch((error: unknown) => {
  console.error('Integration tests failed', error);
  process.exit(1);
});
