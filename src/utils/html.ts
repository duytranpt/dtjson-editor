export interface WebviewHtmlOptions {
  /** `webview.cspSource` – origin allowed to serve local bundled assets. */
  cspSource: string;
  nonce: string;
  scriptUri: string;
  styleUri: string;
  title: string;
}

/**
 * Builds the Webview HTML shell.
 *
 * CSP notes:
 * - Scripts: only our bundle, gated by a per-load nonce. No 'unsafe-eval', so
 *   features of the JSON editor library that rely on `new Function` (JS/Lodash
 *   query languages) are intentionally blocked.
 * - Styles: 'unsafe-inline' is required because vanilla-jsoneditor injects its
 *   stylesheet through a runtime <style> element that cannot carry a nonce.
 * - No network origins at all: the editor is fully offline.
 */
export function buildWebviewHtml(options: WebviewHtmlOptions): string {
  const { cspSource, nonce, scriptUri, styleUri, title } = options;
  const csp = [
    `default-src 'none'`,
    `img-src ${cspSource} data:`,
    `font-src ${cspSource}`,
    `style-src ${cspSource} 'unsafe-inline'`,
    `script-src 'nonce-${nonce}'`,
  ].join('; ');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="${csp}">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="stylesheet" href="${escapeAttribute(styleUri)}">
  <title>${escapeHtml(title)}</title>
</head>
<body>
  <div id="app"></div>
  <script nonce="${nonce}" src="${escapeAttribute(scriptUri)}"></script>
</body>
</html>`;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const escapeAttribute = escapeHtml;
