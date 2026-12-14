import { EditorView } from '@codemirror/view';
import {
  createJSONEditor,
  isTextContent,
  type JSONEditorPropsOptional,
  type JSONEditorSelection,
  type JsonEditor,
  Mode,
  SelectionType,
  type TextSelection,
} from 'vanilla-jsoneditor';
import { computeTextEdit, mapOffset, type TextEdit } from '../../../src/services/TextDiff';
import { locatingJsonParser } from '../../../src/services/JsonParser';
import { isMac } from '../platform';
import { createViewHost } from './PanelFrame';

/**
 * vanilla-jsoneditor's text mode debounces `onChange` by 300 ms internally
 * (`debounce(onChangeCodeMirrorValue, 300)` in v3.13). Kept in sync manually.
 */
export const CODE_VIEW_INPUT_DELAY_MS = 300;

export interface CodePanelOptions {
  onTextChange: (text: string) => void;
  onError: (error: unknown) => void;
}

/**
 * Code view: vanilla-jsoneditor in text mode (CodeMirror).
 *
 * The library's `update()` replaces the whole CodeMirror document, which would
 * reset the cursor. The last known selection is therefore mapped through the
 * minimal diff and restored after every programmatic update.
 */
export class CodePanel {
  readonly element: HTMLElement;
  private editor: { instance: JsonEditor; container: HTMLElement } | undefined;
  private text = '';
  private selection: TextSelection | undefined;
  private indentation = 2;

  constructor(private readonly options: CodePanelOptions) {
    this.element = createViewHost('JSON text view', 'code');
  }

  showText(text: string): void {
    if (!this.editor) {
      this.editor = this.createEditor(text);
      this.text = text;
      return;
    }
    if (text === this.text) {
      return;
    }
    this.text = text;
    if (!this.applyMinimalChange(this.editor.container, text)) {
      this.replaceAll(this.editor.instance, text);
    }
  }

  /**
   * Fast path: hand CodeMirror only the changed range. The library's
   * `update()` replaces the whole document, which costs ~0.9 s on a 6 MB file;
   * a range change is proportional to the edit, and CodeMirror maps the cursor
   * and scroll position itself.
   *
   * The diff is computed against CodeMirror's own document, not `this.text`, so
   * input the library is still debouncing cannot skew the offsets (the snapshot
   * wins, as everywhere else). The library notices the change via its update
   * listener and reports it through onChange, where it is recognised as ours.
   */
  private applyMinimalChange(container: HTMLElement, text: string): boolean {
    const view = EditorView.findFromDOM(container);
    if (!view) {
      return false;
    }
    const edit = computeTextEdit(view.state.doc.toString(), text);
    if (edit) {
      view.dispatch({ changes: { from: edit.start, to: edit.end, insert: edit.text } });
    }
    return true;
  }

  /** Fallback when no CodeMirror view is mounted: full replace, then restore the mapped selection. */
  private replaceAll(instance: JsonEditor, text: string): void {
    const previous = instance.get();
    const previousText = isTextContent(previous) ? previous.text : '';
    const edit = computeTextEdit(previousText, text);
    const selection = this.selection;
    instance.update({ text });
    if (selection && edit) {
      instance.select(mapSelection(selection, edit, text.length));
    }
  }

  /** Puts the cursor at `offset` and focuses the editor (used to reveal parse errors). */
  revealOffset(offset: number): void {
    if (!this.editor) return;
    const position = Math.min(Math.max(0, offset), this.text.length);
    this.editor.instance.select({ type: SelectionType.text, ranges: [{ anchor: position, head: position }], main: 0 });
    this.editor.instance.focus();
  }

  /**
   * Opens CodeMirror's search panel. Not exposed by the library API, so the
   * "Mod-f" key combo is dispatched to the editor content (non-bubbling).
   */
  openSearch(): boolean {
    const content = this.editor?.container.querySelector<HTMLElement>('.cm-content');
    if (!content) return false;
    content.focus();
    content.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', metaKey: isMac, ctrlKey: !isMac, cancelable: true }),
    );
    return true;
  }

  /** Destroys the editor so the next text is rendered from scratch (Refresh). */
  reset(): void {
    if (!this.editor) return;
    const { instance, container } = this.editor;
    this.editor = undefined;
    this.text = '';
    this.selection = undefined;
    container.remove();
    void instance.destroy();
  }

  /**
   * Makes the editor emit a change it is still debouncing. In text mode
   * `validate()` flushes the pending onChange synchronously before validating.
   */
  flushPendingInput(): void {
    this.editor?.instance.validate();
  }

  setIndentation(indentation: number): void {
    this.indentation = indentation;
    this.editor?.instance.updateProps({ indentation });
  }

  private createEditor(text: string): { instance: JsonEditor; container: HTMLElement } {
    const container = document.createElement('div');
    container.className = 'panel__editor-instance';
    this.element.append(container);
    const props: JSONEditorPropsOptional = {
      content: { text },
      mode: Mode.text,
      parser: locatingJsonParser,
      indentation: this.indentation,
      mainMenuBar: false,
      navigationBar: false,
      statusBar: false,
      askToFormat: false,
      onError: this.options.onError,
      onSelect: (selection) => {
        if (isTextSelection(selection)) {
          this.selection = selection;
        }
      },
      // Fired for user edits and (debounced) for our own range changes; the
      // latter carry exactly the text we set and are ignored.
      onChange: (content) => {
        if (isTextContent(content) && content.text !== this.text) {
          this.text = content.text;
          this.options.onTextChange(content.text);
        }
      },
      // The library refuses text mode above 10 MB by default; the code view is
      // essential here, so large documents get our own warning instead (App).
      maxDocumentSizeTextMode: Number.MAX_SAFE_INTEGER,
    };
    return { instance: createJSONEditor({ target: container, props }), container };
  }
}

function isTextSelection(selection: JSONEditorSelection | undefined): selection is TextSelection {
  return selection?.type === SelectionType.text;
}

function mapSelection(selection: TextSelection, edit: TextEdit, maxOffset: number): TextSelection {
  const clamp = (offset: number): number => Math.min(maxOffset, Math.max(0, mapOffset(offset, edit)));
  return {
    ...selection,
    ranges: selection.ranges.map((range) => ({ anchor: clamp(range.anchor), head: clamp(range.head) })),
  };
}
