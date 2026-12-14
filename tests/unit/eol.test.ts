import { describe, expect, it } from 'vitest';
import { toEol, toLf } from '../../src/utils/eol';

describe('eol', () => {
  it('normalizes CRLF to LF', () => {
    expect(toLf('a\r\nb\r\n')).toBe('a\nb\n');
  });

  it('converts LF (and stray CRLF) to the document EOL', () => {
    expect(toEol('a\nb\r\nc', '\r\n')).toBe('a\r\nb\r\nc');
    expect(toEol('a\nb', '\n')).toBe('a\nb');
  });
});
