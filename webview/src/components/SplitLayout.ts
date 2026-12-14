import {
  DEFAULT_SPLIT_RATIO,
  MAX_SPLIT_RATIO,
  MIN_SPLIT_RATIO,
  type SplitOrientation,
  clampRatio,
  orientationForWidth,
  ratioForKey,
  ratioFromPointer,
} from '../layout/splitMath';

export interface SplitLayoutOptions {
  initialRatio?: number;
  /** Called when the user finishes a resize (drag end, key press, reset). */
  onRatioCommitted: (ratio: number) => void;
}

/**
 * Two resizable panels separated by a draggable divider.
 *
 * Side by side on wide editors, stacked (first panel on top) on narrow ones.
 * The divider is a focusable ARIA separator: arrow keys resize, Home/End jump
 * to the limits, double-click resets to 50/50.
 */
export class SplitLayout {
  readonly element: HTMLElement;
  private readonly divider: HTMLElement;
  private ratio: number;
  private orientation: SplitOrientation = 'horizontal';
  private activePointerId: number | undefined;

  constructor(
    private readonly first: HTMLElement,
    second: HTMLElement,
    private readonly options: SplitLayoutOptions,
  ) {
    this.ratio = clampRatio(options.initialRatio ?? DEFAULT_SPLIT_RATIO);

    this.element = document.createElement('div');
    this.element.className = 'split';

    this.divider = document.createElement('div');
    this.divider.className = 'split__divider';
    this.divider.tabIndex = 0;
    this.divider.setAttribute('role', 'separator');
    this.divider.setAttribute('aria-label', 'Resize editor and compare panels');
    this.divider.setAttribute('aria-valuemin', String(Math.round(MIN_SPLIT_RATIO * 100)));
    this.divider.setAttribute('aria-valuemax', String(Math.round(MAX_SPLIT_RATIO * 100)));

    first.classList.add('split__pane', 'split__pane--first');
    second.classList.add('split__pane', 'split__pane--second');
    this.element.append(first, this.divider, second);

    this.bindDividerEvents();
    new ResizeObserver(([entry]) => {
      if (entry) this.setOrientation(orientationForWidth(entry.contentRect.width));
    }).observe(this.element);
    this.apply();
  }

  private bindDividerEvents(): void {
    this.divider.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      this.activePointerId = event.pointerId;
      this.divider.setPointerCapture(event.pointerId);
      this.element.classList.add('split--dragging');
    });

    this.divider.addEventListener('pointermove', (event) => {
      if (event.pointerId !== this.activePointerId) return;
      const rect = this.element.getBoundingClientRect();
      this.ratio =
        this.orientation === 'horizontal'
          ? ratioFromPointer(event.clientX, rect.left, rect.width)
          : ratioFromPointer(event.clientY, rect.top, rect.height);
      this.apply();
    });

    const endDrag = (event: PointerEvent): void => {
      if (event.pointerId !== this.activePointerId) return;
      this.activePointerId = undefined;
      this.divider.releasePointerCapture(event.pointerId);
      this.element.classList.remove('split--dragging');
      this.commit();
    };
    this.divider.addEventListener('pointerup', endDrag);
    this.divider.addEventListener('pointercancel', endDrag);

    this.divider.addEventListener('dblclick', () => {
      this.ratio = DEFAULT_SPLIT_RATIO;
      this.apply();
      this.commit();
    });

    this.divider.addEventListener('keydown', (event) => {
      const next = ratioForKey(this.ratio, event.key);
      if (next === undefined) return;
      event.preventDefault();
      this.ratio = next;
      this.apply();
      this.commit();
    });
  }

  private setOrientation(orientation: SplitOrientation): void {
    if (orientation === this.orientation && this.element.dataset['orientation']) return;
    this.orientation = orientation;
    this.apply();
  }

  private apply(): void {
    this.element.dataset['orientation'] = this.orientation;
    // A separator between side-by-side panes is itself vertical, and vice versa.
    this.divider.setAttribute('aria-orientation', this.orientation === 'horizontal' ? 'vertical' : 'horizontal');
    this.divider.setAttribute('aria-valuenow', String(Math.round(this.ratio * 100)));
    this.first.style.flexBasis = `${this.ratio * 100}%`;
  }

  /** Hides the second pane (and the divider); the first one then fills the split. */
  setSecondVisible(visible: boolean): void {
    this.element.dataset['layout'] = visible ? 'split' : 'single';
  }

  private commit(): void {
    this.options.onRatioCommitted(this.ratio);
  }
}
