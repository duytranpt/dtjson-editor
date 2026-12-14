import type { EditorMode } from '../../../src/types/MessageTypes';

const OPTIONS: ReadonlyArray<{ mode: EditorMode; label: string; description: string }> = [
  { mode: 'text', label: 'text', description: 'Edit the JSON as text' },
  { mode: 'tree', label: 'tree', description: 'Edit the JSON as a tree' },
];

/** Segmented `text | tree` switch in the editor pane header. */
export class ModeSwitch {
  readonly element: HTMLElement;
  private readonly buttons = new Map<EditorMode, HTMLButtonElement>();

  constructor(onSelect: (mode: EditorMode) => void) {
    this.element = document.createElement('div');
    this.element.className = 'mode-switch';
    this.element.setAttribute('role', 'group');
    this.element.setAttribute('aria-label', 'Editor mode');
    for (const option of OPTIONS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'mode-switch__button';
      button.textContent = option.label;
      button.title = option.description;
      button.dataset['mode'] = option.mode;
      button.addEventListener('click', () => onSelect(option.mode));
      this.buttons.set(option.mode, button);
      this.element.append(button);
    }
  }

  setMode(mode: EditorMode): void {
    for (const [value, button] of this.buttons) {
      button.setAttribute('aria-pressed', String(value === mode));
    }
  }
}
