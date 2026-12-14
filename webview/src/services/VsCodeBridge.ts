import type { EditorMode, ExtensionMessage, WebviewMessage } from '../../../src/types/MessageTypes';
import { parseExtensionMessage } from './ExtensionMessageParser';

/** UI state persisted by VS Code across webview reloads (tab hidden/shown). */
export interface WebviewState {
  splitRatio?: number;
  /** Mode chosen in this editor; overrides `defaultMode` once set. */
  mode?: EditorMode;
  compareOpen?: boolean;
  /** Compare side content, kept only up to MAX_PERSISTED_COMPARE_LENGTH. */
  compareText?: string;
  compareLabel?: string;
}

/**
 * VS Code serializes the state on every update; larger compare texts are not
 * persisted (they are lost when the tab is hidden and the webview reloads).
 */
export const MAX_PERSISTED_COMPARE_LENGTH = 1024 * 1024;

interface VsCodeApi {
  postMessage(message: WebviewMessage): void;
  getState(): unknown;
  setState(state: WebviewState): void;
}

declare function acquireVsCodeApi(): VsCodeApi;

/**
 * Typed wrapper around the Webview <-> Extension Host channel.
 * `acquireVsCodeApi` may only be called once per webview, so create exactly one bridge.
 */
export class VsCodeBridge {
  private readonly api: VsCodeApi = acquireVsCodeApi();

  post(message: WebviewMessage): void {
    this.api.postMessage(message);
  }

  onMessage(handler: (message: ExtensionMessage) => void): void {
    window.addEventListener('message', (event: MessageEvent<unknown>) => {
      const message = parseExtensionMessage(event.data);
      if (message) {
        handler(message);
      }
    });
  }

  getState(): WebviewState {
    const state = this.api.getState();
    if (typeof state !== 'object' || state === null) {
      return {};
    }
    const { splitRatio, mode, compareOpen, compareText, compareLabel } = state as Record<string, unknown>;
    const result: WebviewState = {};
    if (typeof splitRatio === 'number') result.splitRatio = splitRatio;
    if (mode === 'tree' || mode === 'text') result.mode = mode;
    if (typeof compareOpen === 'boolean') result.compareOpen = compareOpen;
    if (typeof compareText === 'string') result.compareText = compareText;
    if (typeof compareLabel === 'string') result.compareLabel = compareLabel;
    return result;
  }

  updateState(patch: Partial<WebviewState>): void {
    this.api.setState({ ...this.getState(), ...patch });
  }

  /** Forwards uncaught webview errors to the extension log. */
  reportError(error: unknown): void {
    const message = error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error);
    this.post({ type: 'error', message });
  }
}
