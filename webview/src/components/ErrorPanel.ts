/** Slim banner under the toolbar showing the current JSON parse error. */
export class ErrorPanel {
  readonly element: HTMLElement;

  constructor() {
    this.element = document.createElement('div');
    this.element.className = 'error-panel';
    this.element.setAttribute('role', 'status');
    this.element.setAttribute('aria-live', 'polite');
    this.element.hidden = true;
  }

  show(message: string): void {
    this.element.textContent = `Invalid JSON: ${message}`;
    this.element.hidden = false;
  }

  hide(): void {
    this.element.hidden = true;
    this.element.textContent = '';
  }
}
