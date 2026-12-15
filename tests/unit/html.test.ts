import { describe, expect, it } from 'vitest';
import { buildWebviewHtml, escapeHtml } from '../../src/utils/html';
import { createNonce } from '../../src/utils/nonce';

const baseOptions = {
  cspSource: 'https://webview.test',
  nonce: 'abc123',
  scriptUri: 'https://webview.test/dist/webview/main.js',
  styleUri: 'https://webview.test/dist/webview/global.css',
  title: 'DTJson Editor – data.json',
};

function extractCsp(html: string): string {
  const match = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html);
  if (!match?.[1]) throw new Error('CSP meta tag missing');
  return match[1];
}

describe('buildWebviewHtml', () => {
  it('locks scripts to the nonce and forbids eval / remote origins', () => {
    const csp = extractCsp(buildWebviewHtml(baseOptions));
    expect(csp).toContain(`default-src 'none'`);
    expect(csp).toContain(`script-src 'nonce-abc123'`);
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).not.toMatch(/https?:\/\/(?!webview\.test)/);
  });

  it('attaches the nonce to the bundled script', () => {
    const html = buildWebviewHtml(baseOptions);
    expect(html).toContain(`<script nonce="abc123" src="${baseOptions.scriptUri}"></script>`);
  });

  it('escapes the document title', () => {
    const html = buildWebviewHtml({ ...baseOptions, title: '<img src=x onerror=alert(1)>.json' });
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;.json');
  });
});

describe('escapeHtml', () => {
  it('escapes all HTML-significant characters', () => {
    expect(escapeHtml(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&#39;');
  });
});

describe('createNonce', () => {
  it('returns unique, non-trivial values', () => {
    const nonces = new Set(Array.from({ length: 50 }, createNonce));
    expect(nonces.size).toBe(50);
    for (const nonce of nonces) expect(nonce.length).toBeGreaterThanOrEqual(16);
  });
});
