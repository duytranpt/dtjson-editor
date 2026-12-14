import { defaultKeymap, history, historyKeymap, indentWithTab, redo, undo } from '@codemirror/commands';
import { json } from '@codemirror/lang-json';
import { bracketMatching, HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { goToNextChunk, goToPreviousChunk, MergeView } from '@codemirror/merge';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { EditorState, type Extension } from '@codemirror/state';
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  placeholder,
} from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { computeTextEdit } from '../../../src/services/TextDiff';
import { createPanelFrame } from './PanelFrame';

export interface ComparePanelOptions {
  onOpenFile: () => void;
  /** The compare text or its label changed (debounced), e.g. to persist it. */
  onCompareChange: (text: string, label: string | undefined) => void;
  onNotice: (message: string, kind: 'success' | 'error') => void;
}

/** Delay before the difference count and validity of the compare text are refreshed. */
const SUMMARY_DELAY_MS = 200;

/**
 * Compare panel: a side-by-side text diff (CodeMirror merge view) between the
 * current document (left, read-only, follows every change) and a JSON the user
 * pastes, types or loads from a file (right, editable, never written anywhere).
 *
 * The merge view is created the first time the panel is shown, and the
 * document side is only refreshed while the panel is visible, so a hidden
 * panel costs nothing while the document is edited.
 */
export class ComparePanel {
  readonly element: HTMLElement;
  private readonly body: HTMLElement;
  private readonly summary: HTMLElement;
  private readonly compareLabel: HTMLElement;
  private readonly buttons: Record<'previous' | 'next' | 'format' | 'clear', HTMLButtonElement>;
  private view: MergeView | undefined;
  private visible = false;
  private documentText = '';
  private documentOutdated = false;
  private compareText: string;
  private label: string | undefined;
  private indentation = 2;
  private summaryTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly options: ComparePanelOptions,
    initial: { text?: string; label?: string },
  ) {
    const frame = createPanelFrame('Compare', 'Compare JSON', 'compare');
    this.element = frame.element;
    this.compareText = initial.text ?? '';
    this.label = initial.label;

    this.summary = document.createElement('span');
    this.summary.className = 'compare__summary';
    const actions = document.createElement('div');
    actions.className = 'panel__actions';
    this.buttons = {
      previous: createButton('↑', 'Previous difference', () => this.goToChunk(goToPreviousChunk)),
      next: createButton('↓', 'Next difference', () => this.goToChunk(goToNextChunk)),
      format: createButton('Format', 'Format the JSON on the compare side', () => this.formatCompare()),
      clear: createButton('Clear', 'Clear the compare side', () => this.setCompareText('', undefined)),
    };
    actions.append(
      this.buttons.previous,
      this.buttons.next,
      createButton('Open File…', 'Load a file into the compare side', () => options.onOpenFile()),
      this.buttons.format,
      this.buttons.clear,
    );
    frame.header.append(this.summary, actions);

    // Column titles, aligned with the two editors of the merge view.
    const titles = document.createElement('div');
    titles.className = 'compare__titles';
    const documentLabel = document.createElement('span');
    documentLabel.textContent = 'Document';
    this.compareLabel = document.createElement('span');
    titles.append(documentLabel, this.compareLabel);

    this.body = frame.host;
    this.body.classList.add('compare__body');
    frame.element.insertBefore(titles, this.body);
    this.renderSummary();
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    if (!visible) return;
    if (!this.view) {
      this.view = this.createView();
      this.documentOutdated = false;
    } else if (this.documentOutdated) {
      this.documentOutdated = false;
      replaceDoc(this.view.a, this.documentText);
    }
    this.renderSummary();
  }

  /** Latest document text (LF). Applied immediately while visible, otherwise when shown. */
  setDocumentText(text: string): void {
    if (text === this.documentText) return;
    this.documentText = text;
    if (this.view && this.visible) {
      replaceDoc(this.view.a, text);
      this.renderSummary();
    } else {
      this.documentOutdated = true;
    }
  }

  /** Replaces the compare side (file loaded, Clear). Undoable inside the compare editor. */
  setCompareText(text: string, label: string | undefined): void {
    this.label = label;
    this.compareText = text;
    if (this.view) {
      replaceDoc(this.view.b, text);
    }
    this.options.onCompareChange(text, label);
    this.renderSummary();
  }

  setIndentation(indentation: number): void {
    this.indentation = indentation;
  }

  /**
   * Undo/redo typed in the compare editor belong to that editor, not to the
   * document. Returns true when `target` is inside it and the command ran.
   */
  handleHistoryShortcut(target: EventTarget | null, command: 'undo' | 'redo'): boolean {
    const editor = this.view?.b;
    if (!editor || !(target instanceof Node) || !editor.dom.contains(target)) {
      return false;
    }
    (command === 'undo' ? undo : redo)(editor);
    return true;
  }

  private createView(): MergeView {
    const shared: Extension[] = [
      lineNumbers(),
      highlightActiveLineGutter(),
      drawSelection(),
      bracketMatching(),
      highlightSelectionMatches(),
      json(),
      syntaxHighlighting(jsonHighlightStyle),
      vscodeTheme,
    ];
    return new MergeView({
      a: {
        doc: this.documentText,
        extensions: [...shared, EditorState.readOnly.of(true), keymap.of(searchKeymap)],
      },
      b: {
        doc: this.compareText,
        extensions: [
          ...shared,
          history(),
          highlightActiveLine(),
          placeholder('Paste or type JSON to compare with the document, or use Open File…'),
          keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) this.scheduleSummary();
          }),
        ],
      },
      parent: this.body,
      highlightChanges: true,
      gutter: true,
      collapseUnchanged: { margin: 3, minSize: 8 },
      // Large, very different documents fall back to a coarser diff instead of freezing.
      diffConfig: { scanLimit: 5000, timeout: 500 },
    });
  }

  private scheduleSummary(): void {
    if (this.summaryTimer !== undefined) clearTimeout(this.summaryTimer);
    this.summaryTimer = setTimeout(() => {
      this.summaryTimer = undefined;
      if (!this.view) return;
      this.compareText = this.view.b.state.doc.toString();
      this.options.onCompareChange(this.compareText, this.label);
      this.renderSummary();
    }, SUMMARY_DELAY_MS);
  }

  private renderSummary(): void {
    const isEmpty = this.compareText.length === 0;
    this.element.classList.toggle('compare--empty', isEmpty);
    this.compareLabel.textContent = this.label ?? 'Compare with';
    this.compareLabel.title = this.label ?? '';
    const count = this.view && this.visible && !isEmpty ? this.view.chunks.length : undefined;
    let summary = '';
    if (isEmpty) {
      summary = 'Paste JSON on the right';
    } else if (count !== undefined) {
      summary = count === 0 ? 'No differences' : `${count} difference${count === 1 ? '' : 's'}`;
      if (!isValidJson(this.compareText)) summary += ' · invalid JSON';
    }
    this.summary.textContent = summary;
    this.buttons.previous.disabled = !count;
    this.buttons.next.disabled = !count;
    this.buttons.format.disabled = isEmpty;
    this.buttons.clear.disabled = isEmpty;
  }

  private goToChunk(command: typeof goToNextChunk): void {
    const editor = this.view?.b;
    if (!editor) return;
    command(editor);
    editor.focus();
  }

  private formatCompare(): void {
    const editor = this.view?.b;
    if (!editor) return;
    const text = editor.state.doc.toString();
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      this.options.onNotice('Cannot format: the compare JSON is invalid', 'error');
      return;
    }
    replaceDoc(editor, JSON.stringify(value, null, this.indentation) + (text.endsWith('\n') ? '\n' : ''));
  }
}

/** Dispatches only the changed range, so cursor, scroll and diff work stay proportional to the edit. */
function replaceDoc(view: EditorView, text: string): void {
  const edit = computeTextEdit(view.state.doc.toString(), text);
  if (edit) {
    view.dispatch({ changes: { from: edit.start, to: edit.end, insert: edit.text } });
  }
}

function isValidJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

function createButton(label: string, title: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'toolbar__button';
  button.textContent = label;
  button.title = title;
  button.setAttribute('aria-label', title);
  button.addEventListener('click', onClick);
  return button;
}

/** Same token colors as the tree/text views (theme.css maps them to VS Code variables). */
const jsonHighlightStyle = HighlightStyle.define([
  { tag: tags.propertyName, color: 'var(--jse-key-color)' },
  { tag: tags.string, color: 'var(--jse-value-color-string)' },
  { tag: tags.number, color: 'var(--jse-value-color-number)' },
  { tag: [tags.bool, tags.null], color: 'var(--jse-value-color-boolean)' },
  { tag: [tags.punctuation, tags.separator, tags.brace, tags.squareBracket], color: 'var(--jse-delimiter-color)' },
]);

/**
 * Editor chrome and diff colors from the VS Code theme. Defined as a theme
 * (not plain CSS) so it outranks the merge view's base theme.
 */
const vscodeTheme = EditorView.theme({
  '&': {
    height: '100%',
    color: 'var(--vscode-editor-foreground)',
    backgroundColor: 'var(--vscode-editor-background)',
    fontSize: 'var(--vscode-editor-font-size)',
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--vscode-editor-font-family)' },
  '.cm-content': { caretColor: 'var(--vscode-editorCursor-foreground)' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--vscode-editorCursor-foreground)' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
    { backgroundColor: 'var(--vscode-editor-selectionBackground)' },
  '.cm-gutters': {
    color: 'var(--vscode-editorLineNumber-foreground)',
    backgroundColor: 'var(--vscode-editorGutter-background, var(--vscode-editor-background))',
    border: 'none',
  },
  '.cm-activeLine': { backgroundColor: 'var(--vscode-editor-lineHighlightBackground, transparent)' },
  '.cm-activeLineGutter': {
    color: 'var(--vscode-editorLineNumber-activeForeground)',
    backgroundColor: 'transparent',
  },
  '.cm-placeholder': { color: 'var(--vscode-editor-placeholder-foreground, var(--vscode-input-placeholderForeground))' },
  '.cm-matchingBracket, &.cm-focused .cm-matchingBracket': {
    backgroundColor: 'var(--vscode-editorBracketMatch-background)',
    outline: '1px solid var(--vscode-editorBracketMatch-border, transparent)',
  },
  '.cm-selectionMatch, .cm-searchMatch': { backgroundColor: 'var(--vscode-editor-findMatchHighlightBackground)' },
  '.cm-searchMatch-selected': { backgroundColor: 'var(--vscode-editor-findMatchBackground)' },
  '.cm-panels': {
    color: 'var(--vscode-editorWidget-foreground, var(--vscode-foreground))',
    backgroundColor: 'var(--vscode-editorWidget-background)',
  },
  '.cm-panels.cm-panels-top': { borderBottom: '1px solid var(--vscode-editorWidget-border, transparent)' },
  '.cm-textfield': {
    color: 'var(--vscode-input-foreground)',
    backgroundColor: 'var(--vscode-input-background)',
    border: '1px solid var(--vscode-input-border, transparent)',
  },
  '.cm-button': {
    color: 'var(--vscode-button-secondaryForeground)',
    backgroundImage: 'none',
    backgroundColor: 'var(--vscode-button-secondaryBackground)',
    border: 'none',
  },
  // Diff: removed on the document side, inserted on the compare side.
  '&.cm-merge-a .cm-changedLine, .cm-deletedChunk': {
    backgroundColor: 'var(--vscode-diffEditor-removedLineBackground, rgba(255, 0, 0, 0.1))',
  },
  '&.cm-merge-b .cm-changedLine': {
    backgroundColor: 'var(--vscode-diffEditor-insertedLineBackground, rgba(155, 185, 85, 0.1))',
  },
  '&.cm-merge-a .cm-changedText': {
    background: 'var(--vscode-diffEditor-removedTextBackground, rgba(255, 0, 0, 0.3))',
  },
  '&.cm-merge-b .cm-changedText': {
    background: 'var(--vscode-diffEditor-insertedTextBackground, rgba(155, 185, 85, 0.3))',
  },
  '&.cm-merge-a .cm-changedLineGutter': {
    background: 'var(--vscode-editorGutter-deletedBackground, var(--vscode-diffEditor-removedTextBackground))',
  },
  '&.cm-merge-b .cm-changedLineGutter': {
    background: 'var(--vscode-editorGutter-addedBackground, var(--vscode-diffEditor-insertedTextBackground))',
  },
  '.cm-collapsedLines': {
    color: 'var(--vscode-descriptionForeground)',
    background: 'var(--vscode-editorWidget-background)',
  },
});
