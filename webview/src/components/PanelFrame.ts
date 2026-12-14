export interface PanelFrame {
  element: HTMLElement;
  header: HTMLElement;
  host: HTMLElement;
}

/** Chrome for a pane of the split: a section with a header and a body. */
export function createPanelFrame(title: string, ariaLabel: string, modifier: string): PanelFrame {
  const element = document.createElement('section');
  element.className = `panel panel--${modifier}`;
  element.setAttribute('aria-label', ariaLabel);

  const header = document.createElement('header');
  header.className = 'panel__header';
  if (title) {
    const titleElement = document.createElement('span');
    titleElement.className = 'panel__title';
    titleElement.textContent = title;
    header.append(titleElement);
  }

  const host = document.createElement('div');
  host.className = 'panel__editor';
  element.append(header, host);
  return { element, header, host };
}

/** Body of one editor view (tree or text) inside the shared editor pane. */
export function createViewHost(ariaLabel: string, modifier: string): HTMLElement {
  const element = document.createElement('div');
  element.className = `panel__editor view view--${modifier}`;
  element.setAttribute('aria-label', ariaLabel);
  return element;
}
