import type { JsonStats } from '../../../src/services/JsonStats';

export type NoticeKind = 'info' | 'success' | 'error';

const NOTICE_DURATION_MS = 3000;

/**
 * Footer: `Valid JSON | Objects: 3 | Arrays: 2 | Properties: 12 | Items: 7 | Lines: 25 | Modified`,
 * plus a transient notice on the right for tool feedback ("Formatted", "Copied", …).
 */
export class StatusBar {
  readonly element: HTMLElement;
  private readonly validity = this.item();
  private readonly stats = this.item();
  private readonly lines = this.item();
  private readonly dirty = this.item();
  private readonly notice = this.item('status-bar__notice');
  private noticeTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.element = document.createElement('footer');
    this.element.className = 'status-bar';
    this.notice.setAttribute('role', 'status');
    this.notice.setAttribute('aria-live', 'polite');
    this.element.append(this.validity, this.stats, this.lines, this.dirty, this.notice);
  }

  setVisible(visible: boolean): void {
    this.element.hidden = !visible;
  }

  /** `stats` is undefined while the text is invalid. */
  setContent(valid: boolean, stats: JsonStats | undefined, lineCount: number): void {
    this.validity.textContent = valid ? 'Valid JSON' : 'Invalid JSON';
    this.validity.classList.toggle('status-bar__item--error', !valid);
    this.stats.hidden = !stats;
    if (stats) {
      this.stats.textContent = `Objects: ${stats.objects} | Arrays: ${stats.arrays} | Properties: ${stats.properties} | Items: ${stats.items}`;
      this.stats.title = 'Object properties and array items across the whole document';
    }
    this.lines.textContent = `Lines: ${lineCount}`;
  }

  setDirty(isDirty: boolean): void {
    this.dirty.textContent = isDirty ? 'Modified' : 'Saved';
  }

  flash(message: string, kind: NoticeKind): void {
    clearTimeout(this.noticeTimer);
    this.notice.textContent = message;
    this.notice.dataset['kind'] = kind;
    this.noticeTimer = setTimeout(() => {
      this.notice.textContent = '';
    }, NOTICE_DURATION_MS);
  }

  private item(extraClass = ''): HTMLElement {
    const element = document.createElement('span');
    element.className = `status-bar__item ${extraClass}`.trim();
    return element;
  }
}
