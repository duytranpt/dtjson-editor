import * as vscode from 'vscode';
import type { EditorMode, EditorSettings } from '../types/MessageTypes';

const MODES: ReadonlyArray<EditorMode> = ['tree', 'text'];

export const SETTINGS_SECTION = 'dtjsonEditor';

/** Reads `dtjsonEditor.*` for a document, clamping to the ranges declared in package.json. */
export function readEditorSettings(scope: vscode.Uri): EditorSettings {
  const config = vscode.workspace.getConfiguration(SETTINGS_SECTION, scope);
  return {
    indentation: clampInteger(config.get<number>('indentation'), 0, 8, 2),
    syncDebounceMs: clampInteger(config.get<number>('syncDebounce'), 0, 2000, 300),
    showStatusBar: config.get<boolean>('showStatusBar') !== false,
    defaultMode: MODES.find((mode) => mode === config.get<string>('defaultMode')) ?? 'tree',
    autoExpandTree: config.get<boolean>('autoExpandTree') === true,
    maxAutoExpandDepth: clampInteger(config.get<number>('maxAutoExpandDepth'), 1, 20, 2),
  };
}

function clampInteger(value: number | undefined, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.round(value)));
}
