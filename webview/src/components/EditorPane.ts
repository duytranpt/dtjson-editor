import type { EditorMode } from '../../../src/types/MessageTypes';
import { ModeSwitch } from './ModeSwitch';
import { createPanelFrame } from './PanelFrame';

/**
 * Left pane: the tree and the text view share one frame, and the `text | tree`
 * switch decides which one is shown. Both stay mounted and synchronized, so
 * switching is instant and keeps cursor, scroll and expansion state.
 */
export class EditorPane {
  readonly element: HTMLElement;
  private readonly modeSwitch: ModeSwitch;

  constructor(
    private readonly views: Record<EditorMode, HTMLElement>,
    headerExtras: HTMLElement[],
    onSelectMode: (mode: EditorMode) => void,
  ) {
    const frame = createPanelFrame('', 'JSON editor', 'editor');
    this.element = frame.element;
    this.modeSwitch = new ModeSwitch(onSelectMode);
    frame.header.append(this.modeSwitch.element, ...headerExtras);
    frame.host.replaceWith(views.text, views.tree);
  }

  setMode(mode: EditorMode): void {
    this.modeSwitch.setMode(mode);
    this.element.dataset['mode'] = mode;
    for (const [value, view] of Object.entries(this.views) as [EditorMode, HTMLElement][]) {
      view.hidden = value !== mode;
    }
  }
}
