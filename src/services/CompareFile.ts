import * as path from 'node:path';
import * as vscode from 'vscode';
import { toLf } from '../utils/eol';

/** Larger files would make the side-by-side diff unusable anyway. */
export const MAX_COMPARE_FILE_BYTES = 50 * 1024 * 1024;

export interface CompareFile {
  label: string;
  /** UTF-8 decoded (BOM removed), LF-normalized. */
  text: string;
}

/** Asks for a file to compare with, starting next to `document`. Undefined when cancelled. */
export async function pickCompareFile(document: vscode.Uri): Promise<vscode.Uri | undefined> {
  const picked = await vscode.window.showOpenDialog({
    canSelectFiles: true,
    canSelectFolders: false,
    canSelectMany: false,
    defaultUri: vscode.Uri.joinPath(document, '..'),
    filters: { JSON: ['json', 'jsonc', 'geojson'], 'All files': ['*'] },
    openLabel: 'Compare',
    title: 'Compare with file',
  });
  return picked?.[0];
}

/**
 * Reads a file for the compare panel. Goes through `workspace.fs` so remote
 * and virtual file systems work. Throws an Error with a user-facing message.
 */
export async function readCompareFile(uri: vscode.Uri): Promise<CompareFile> {
  const stat = await vscode.workspace.fs.stat(uri);
  if (stat.size > MAX_COMPARE_FILE_BYTES) {
    throw new Error(`File is too large to compare (limit ${MAX_COMPARE_FILE_BYTES / (1024 * 1024)} MB)`);
  }
  const bytes = await vscode.workspace.fs.readFile(uri);
  // TextDecoder drops a leading UTF-8 BOM by default.
  return { label: path.posix.basename(uri.path), text: toLf(new TextDecoder('utf-8').decode(bytes)) };
}
