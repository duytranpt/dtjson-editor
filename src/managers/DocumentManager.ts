import * as vscode from 'vscode';
import { computeTextEdit } from '../services/TextDiff';
import { toEol, toLf } from '../utils/eol';

export type ReplaceResult = 'applied' | 'unchanged' | 'stale' | 'closed' | 'failed';

interface PendingEdit {
  originId: string;
  expectedText: string;
}

/**
 * Owns every write from webviews into TextDocuments.
 *
 * - Writes are serialized per document, so edits from several webviews on the
 *   same file (and host-side rewrites such as Format) never interleave, and
 *   the stale check runs right before applying.
 * - Only the changed region is replaced (minimal diff), keeping cursors of other
 *   editors stable and undo steps small.
 * - While an edit is being applied, the origin is remembered so the origin's
 *   own `onDidChangeTextDocument` echo can be recognized and skipped.
 */
export class DocumentManager {
  private readonly queues = new Map<string, Promise<unknown>>();
  private readonly pendingEdits = new Map<string, PendingEdit>();

  /**
   * Replaces the document content with `lfText` (LF-normalized).
   * `isStale` is evaluated inside the per-document queue, immediately before writing.
   */
  replaceText(
    document: vscode.TextDocument,
    lfText: string,
    originId: string,
    isStale: () => boolean,
  ): Promise<ReplaceResult> {
    return this.enqueue(document, () => (isStale() ? Promise.resolve('stale') : this.write(document, lfText, originId)));
  }

  /**
   * Computes the new content from the current one inside the queue (so it sees
   * every edit queued before it). `transform` returns undefined to leave the
   * document untouched.
   */
  rewriteText(
    document: vscode.TextDocument,
    originId: string,
    transform: (lfText: string) => string | undefined,
  ): Promise<ReplaceResult> {
    return this.enqueue(document, () => {
      if (document.isClosed) {
        return Promise.resolve('closed');
      }
      const next = transform(toLf(document.getText()));
      return next === undefined ? Promise.resolve('unchanged') : this.write(document, next, originId);
    });
  }

  private async write(document: vscode.TextDocument, lfText: string, originId: string): Promise<ReplaceResult> {
    if (document.isClosed) {
      return 'closed';
    }
    const targetText = toEol(lfText, document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n');
    const change = computeTextEdit(document.getText(), targetText);
    if (!change) {
      return 'unchanged';
    }

    const edit = new vscode.WorkspaceEdit();
    edit.replace(
      document.uri,
      new vscode.Range(document.positionAt(change.start), document.positionAt(change.end)),
      change.text,
    );

    const key = document.uri.toString();
    this.pendingEdits.set(key, { originId, expectedText: targetText });
    try {
      return (await vscode.workspace.applyEdit(edit)) ? 'applied' : 'failed';
    } finally {
      this.pendingEdits.delete(key);
    }
  }

  /**
   * True when the current document change is the echo of an edit that
   * `originId` is applying right now (same origin and resulting text).
   */
  isOwnEcho(document: vscode.TextDocument, originId: string): boolean {
    const pending = this.pendingEdits.get(document.uri.toString());
    return pending?.originId === originId && pending.expectedText === document.getText();
  }

  private enqueue<T>(document: vscode.TextDocument, task: () => Promise<T>): Promise<T> {
    const key = document.uri.toString();
    const previous = this.queues.get(key) ?? Promise.resolve();
    const next = previous.then(task, task);
    // Keep the chain alive even if a task rejects; drop it once idle.
    const settled = next.then(
      () => undefined,
      () => undefined,
    );
    this.queues.set(key, settled);
    void settled.then(() => {
      if (this.queues.get(key) === settled) {
        this.queues.delete(key);
      }
    });
    return next;
  }
}
