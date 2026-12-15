import type { EditorAction } from '../../../src/types/MessageTypes';
import { shortcutLabel } from '../platform';

interface ToolbarAction {
  id: EditorAction;
  label: string;
  description: string;
  shortcut?: string;
}

/** Visual groups, separated by a divider. Order follows the spec's toolbar table. */
const ACTION_GROUPS: ReadonlyArray<ReadonlyArray<ToolbarAction>> = [
  [
    { id: 'format', label: 'Format', description: 'Beautify JSON', shortcut: shortcutLabel('F', true) },
    { id: 'minify', label: 'Minify', description: 'Compact JSON', shortcut: shortcutLabel('M', true) },
    { id: 'validate', label: 'Validate', description: 'Validate current JSON' },
  ],
  [
    { id: 'expandAll', label: 'Expand All', description: 'Expand all tree nodes' },
    { id: 'collapseAll', label: 'Collapse All', description: 'Collapse all tree nodes' },
  ],
  [
    { id: 'copy', label: 'Copy JSON', description: 'Copy complete JSON' },
    { id: 'search', label: 'Search', description: 'Search keys and values', shortcut: shortcutLabel('F') },
    { id: 'refresh', label: 'Refresh', description: 'Reload editor from current document' },
  ],
];

/** Toolbar above both panes. Buttons start disabled until the document is loaded. */
export class Toolbar {
  readonly element: HTMLElement;
  private readonly buttons = new Map<EditorAction, HTMLButtonElement>();

  constructor(onAction: (action: EditorAction) => void) {
    this.element = document.createElement('div');
    this.element.className = 'toolbar';
    this.element.setAttribute('role', 'toolbar');
    this.element.setAttribute('aria-label', 'DTJson Editor actions');

    for (const group of ACTION_GROUPS) {
      const groupElement = document.createElement('div');
      groupElement.className = 'toolbar__group';
      for (const action of group) {
        groupElement.append(this.createButton(action, onAction));
      }
      this.element.append(groupElement);
    }
  }

  setEnabled(enabled: Partial<Record<EditorAction, boolean>>): void {
    for (const [action, isEnabled] of Object.entries(enabled) as [EditorAction, boolean][]) {
      const button = this.buttons.get(action);
      if (button) button.disabled = !isEnabled;
    }
  }

  /** Adds a toggle button at the right end of the toolbar; returns its pressed-state setter. */
  addToggle(label: string, description: string, onToggle: () => void): (pressed: boolean) => void {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'toolbar__button toolbar__toggle';
    button.textContent = label;
    button.title = description;
    button.addEventListener('click', onToggle);
    this.element.append(button);
    return (pressed) => button.setAttribute('aria-pressed', String(pressed));
  }

  private createButton(action: ToolbarAction, onAction: (action: EditorAction) => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'toolbar__button';
    button.textContent = action.label;
    button.dataset['action'] = action.id;
    button.disabled = true;
    button.title = action.shortcut ? `${action.description} (${action.shortcut})` : action.description;
    button.addEventListener('click', () => onAction(action.id));
    this.buttons.set(action.id, button);
    return button;
  }
}
