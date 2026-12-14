import { describe, expect, it } from 'vitest';
import { computeTextEdit, mapOffset, type TextEdit } from '../../src/services/TextDiff';

function apply(text: string, edit: TextEdit | undefined): string {
  return edit ? text.slice(0, edit.start) + edit.text + text.slice(edit.end) : text;
}

describe('computeTextEdit', () => {
  it('returns undefined for identical text', () => {
    expect(computeTextEdit('{"a":1}', '{"a":1}')).toBeUndefined();
  });

  it('produces the minimal replaced region', () => {
    expect(computeTextEdit('{"a": 1}', '{"a": 25}')).toEqual({ start: 6, end: 7, text: '25' });
  });

  it.each([
    ['insertion', 'abc', 'abXc'],
    ['deletion', 'abXc', 'abc'],
    ['full replacement', 'abc', 'xyz'],
    ['from empty', '', '{}'],
    ['to empty', '{}', ''],
    ['repeated characters', 'aaaa', 'aaaaa'],
    ['emoji change', '"😀"', '"😁"'],
    ['crlf line insert', 'a\r\nb', 'a\r\nx\r\nb'],
  ])('round-trips a %s', (_name, oldText, newText) => {
    expect(apply(oldText, computeTextEdit(oldText, newText))).toBe(newText);
  });

  it('never splits a surrogate pair', () => {
    // 😀 = 😀, 😁 = 😁: the shared high surrogate must stay in the edit.
    const edit = computeTextEdit('😀', '😁');
    expect(edit).toEqual({ start: 0, end: 2, text: '😁' });
  });

  it('never splits a CRLF sequence', () => {
    const edit = computeTextEdit('a\r\nb', 'a\rb');
    expect(edit).toBeDefined();
    if (!edit) return;
    expect(edit.start).not.toBe(2);
    expect(apply('a\r\nb', edit)).toBe('a\rb');
  });
});

describe('mapOffset', () => {
  const edit: TextEdit = { start: 6, end: 7, text: '25' }; // '{"a": 1}' -> '{"a": 25}'

  it('keeps offsets before the edit', () => {
    expect(mapOffset(3, edit)).toBe(3);
  });

  it('shifts offsets after the edit by the length delta', () => {
    expect(mapOffset(8, edit)).toBe(9);
  });

  it('moves offsets inside the replaced region to its end', () => {
    expect(mapOffset(6, { start: 2, end: 8, text: 'x' })).toBe(3);
  });
});
