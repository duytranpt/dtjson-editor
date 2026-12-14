import { describe, expect, it } from 'vitest';
import { formatJson, reformatJsonText } from '../../src/services/JsonFormatter';

const MIXED = '{"string":"Hello","number":123,"float":12.5,"boolean":true,"null":null,"array":[],"object":{}}';

describe('formatJson', () => {
  it('uses the given indentation', () => {
    expect(formatJson({ a: [1] }, 2)).toBe('{\n  "a": [\n    1\n  ]\n}');
    expect(formatJson({ a: [1] }, 0)).toBe('{"a":[1]}');
  });
});

describe('reformatJsonText', () => {
  it('formats with indentation and preserves every value and type', () => {
    const result = reformatJsonText(MIXED, 2);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(JSON.parse(result.text)).toEqual(JSON.parse(MIXED));
    expect(result.text).toContain('\n  "float": 12.5,\n');
  });

  it('minifies without any insignificant whitespace', () => {
    const result = reformatJsonText('{\n  "a": [ 1, 2 ],\n  "b": "x y"\n}', 0);
    expect(result).toEqual({ ok: true, text: '{"a":[1,2],"b":"x y"}' });
  });

  it('keeps special characters intact', () => {
    const text = '{"unicode":"Tiếng Việt","emoji":"😀","escaped":"Line 1\\nLine 2","special":"A \\"quoted\\" value"}';
    const result = reformatJsonText(text, 4);
    expect(result.ok && JSON.parse(result.text)).toEqual(JSON.parse(text));
  });

  it('keeps a trailing newline when the document had one', () => {
    expect(reformatJsonText('{"a":1}\n', 0)).toEqual({ ok: true, text: '{"a":1}\n' });
    expect(reformatJsonText('{"a":1}\r\n', 0)).toEqual({ ok: true, text: '{"a":1}\n' });
    expect(reformatJsonText('{"a":1}', 0)).toEqual({ ok: true, text: '{"a":1}' });
  });

  it('refuses invalid JSON and reports where', () => {
    const result = reformatJsonText('{\n  "age":\n}', 2);
    expect(result).toMatchObject({ ok: false, error: { line: 3, column: 1 } });
  });
});
