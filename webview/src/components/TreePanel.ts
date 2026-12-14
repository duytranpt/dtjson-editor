import {
  createJSONEditor,
  expandAll,
  expandSelf,
  isJSONContent,
  isTextContent,
  type JSONEditorPropsOptional,
  type JsonEditor,
  Mode,
} from 'vanilla-jsoneditor';
import { locatingJsonParser } from '../../../src/services/JsonParser';
import { createViewHost } from './PanelFrame';

export interface TreePanelOptions {
  onValueChange: (value: unknown) => void;
  /** The library can emit text content in tree mode (e.g. after its auto-repair). */
  onTextChange: (text: string) => void;
  onError: (error: unknown) => void;
}

/**
 * Tree view: vanilla-jsoneditor in tree mode. Only ever receives valid JSON
 * values; while the code view holds invalid text it keeps the last valid value,
 * becomes read-only and is marked as outdated.
 */
export class TreePanel {
  readonly element: HTMLElement;
  /** "Outdated" badge, shown in the editor pane header while the tree is frozen. */
  readonly staleBadge: HTMLElement;
  private readonly placeholder: HTMLElement;
  private editor: { instance: JsonEditor; container: HTMLElement } | undefined;
  private readOnly = false;
  /** Depth to expand when the editor is created, or undefined for the library default. */
  private autoExpandDepth: number | undefined;

  constructor(private readonly options: TreePanelOptions) {
    this.element = createViewHost('JSON tree view', 'tree');

    this.staleBadge = document.createElement('span');
    this.staleBadge.className = 'panel__badge panel__badge--tree';
    this.staleBadge.textContent = 'Last valid JSON · read-only';
    this.staleBadge.hidden = true;

    this.placeholder = document.createElement('div');
    this.placeholder.className = 'panel__placeholder';
    this.placeholder.hidden = true;
    this.element.append(this.placeholder);
  }

  /** Applies to the next time the tree is created (first load, Refresh). */
  setAutoExpand(enabled: boolean, depth: number): void {
    this.autoExpandDepth = enabled ? depth : undefined;
  }

  get hasValue(): boolean {
    return this.editor !== undefined;
  }

  showValue(value: unknown): void {
    this.placeholder.hidden = true;
    if (this.editor) {
      // `update` (unlike `set`) keeps expansion and selection where possible.
      this.editor.instance.update({ json: value });
      return;
    }
    const container = document.createElement('div');
    container.className = 'panel__editor-instance';
    this.element.append(container);
    const props: JSONEditorPropsOptional = {
      content: { json: value },
      mode: Mode.tree,
      parser: locatingJsonParser,
      readOnly: this.readOnly,
      mainMenuBar: false,
      navigationBar: false,
      statusBar: false,
      onError: this.options.onError,
      onChange: (content) => {
        if (isJSONContent(content)) {
          this.options.onValueChange(content.json);
        } else if (isTextContent(content)) {
          this.options.onTextChange(content.text);
        }
      },
    };
    this.editor = { instance: createJSONEditor({ target: container, props }), container };
    const depth = this.autoExpandDepth;
    if (depth !== undefined) {
      // The library already expanded small documents completely on creation, and
      // `expand` only opens nodes, so collapse first to make the depth a limit.
      this.editor.instance.collapse([], true);
      this.editor.instance.expand([], (relativePath) => relativePath.length < depth);
    }
  }

  /** Invalid text in the code view: freeze the tree so it cannot overwrite the user's text. */
  setOutdated(outdated: boolean): void {
    this.staleBadge.hidden = !outdated || !this.editor;
    if (outdated !== this.readOnly) {
      this.readOnly = outdated;
      this.editor?.instance.updateProps({ readOnly: outdated });
    }
    if (outdated && !this.editor) {
      this.placeholder.textContent = 'The tree appears once the JSON in the code view is valid.';
      this.placeholder.hidden = false;
    }
  }

  expandAll(): void {
    this.editor?.instance.expand([], expandAll);
  }

  /** Collapses everything below the root, keeping the root itself open. */
  collapseAll(): void {
    if (!this.editor) return;
    this.editor.instance.collapse([], true);
    this.editor.instance.expand([], expandSelf);
  }

  /**
   * Opens the tree's search box. The library has no API for it, but its tree
   * handles the "Ctrl+F" key combo (Ctrl or Cmd), so a synthetic keydown is
   * sent to the tree element. It does not bubble, so VS Code never sees it.
   */
  openSearch(): boolean {
    const tree = this.editor?.container.querySelector<HTMLElement>('.jse-tree-mode');
    if (!tree) return false;
    tree.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', ctrlKey: true, cancelable: true }));
    return true;
  }

  /** Destroys the editor so the next value is rendered from scratch (Refresh). */
  reset(): void {
    if (!this.editor) return;
    const { instance, container } = this.editor;
    this.editor = undefined;
    this.staleBadge.hidden = true;
    container.remove();
    void instance.destroy();
  }
}
