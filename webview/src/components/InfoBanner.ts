/** Neutral banner under the toolbar (e.g. large-document performance warning). */
export class InfoBanner {
  readonly element: HTMLElement;

  constructor() {
    this.element = document.createElement('div');
    this.element.className = 'info-banner';
    this.element.setAttribute('role', 'status');
    this.element.hidden = true;
  }

  show(message: string): void {
    if (this.element.textContent !== message) this.element.textContent = message;
    this.element.hidden = false;
  }

  hide(): void {
    this.element.hidden = true;
  }
}
