import { describe, expect, it } from 'vitest';
import { describeJsonError, offsetToLineColumn, validateJson } from '../../src/services/JsonValidator';

describe('validateJson', () => {
  it.each([
    ['simple object', '{\n  "name": "John",\n  "age": 25\n}'],
    ['mixed types', '{"string":"Hello","number":123,"float":12.5,"boolean":true,"null":null,"array":[],"object":{}}'],
    ['special characters', '{"unicode":"Tiếng Việt","emoji":"😀","escaped":"Line 1\\nLine 2","special":"A \\"quoted\\" value"}'],
    ['top-level array', '[1, 2, 3]'],
    ['top-level scalar', '"just a string"'],
  ])('accepts %s and preserves types', (_name, text) => {
    const result = validateJson(text);
    expect(result).toEqual({ valid: true, value: JSON.parse(text) });
  });

  it('reports the spec example with line and column', () => {
    const result = validateJson('{\n  "name": "John",\n  "age":\n}');
    expect(result.valid).toBe(false);
    if (result.valid) return;
    expect(result.error).toMatchObject({ line: 4, column: 1, message: "Unexpected '}'" });
    expect(describeJsonError(result.error)).toBe("Unexpected '}' at line 4, column 1");
  });

  it.each([
    ['empty document', '', 1, 1, 'Unexpected end of JSON input'],
    ['unterminated string', '{"a": "abc', 1, 7, 'Unterminated string'],
    ['missing colon', '{"a" 1}', 1, 6, "Expected ':' after the property name but found '1'"],
    ['unquoted key', '{a: 1}', 1, 2, "Expected a property name in double quotes but found 'a'"],
    ['trailing comma in object', '{"a": 1,\n}', 2, 1, 'Trailing comma is not allowed in JSON'],
    ['trailing comma in array', '[1, 2, ]', 1, 8, 'Trailing comma is not allowed in JSON'],
    ['missing comma', '[1 2]', 1, 4, "Expected ',' or ']' but found '2'"],
    ['leading zero', '[01]', 1, 3, 'Invalid number'],
    ['bad literal', '[tru]', 1, 2, "Unexpected 't'"],
    ['bad escape', '["\\x"]', 1, 3, 'Invalid escape sequence in string'],
    ['raw newline in string', '["a\nb"]', 1, 4, 'Control characters must be escaped inside strings'],
    ['data after value', '{} {}', 1, 4, "Unexpected '{' after the JSON value"],
    ['single quotes', "{'a': 1}", 1, 2, "Expected a property name in double quotes but found '''"],
  ])('locates %s', (_name, text, line, column, message) => {
    const result = validateJson(text);
    expect(result.valid).toBe(false);
    if (result.valid) return;
    expect(result.error).toMatchObject({ line, column, message });
  });

  it('never reports a location for text that JSON.parse accepts', () => {
    // Sanity check that the locator agrees with the native parser on tricky valid input.
    const text = '{"a":[-0.5e+10,1E2,0,"\\u00e9\\/"],"b":{"c":[]}}';
    expect(validateJson(text).valid).toBe(true);
  });
});

describe('offsetToLineColumn', () => {
  it('converts offsets to 1-based line/column', () => {
    expect(offsetToLineColumn('ab\ncd', 0)).toEqual({ line: 1, column: 1 });
    expect(offsetToLineColumn('ab\ncd', 4)).toEqual({ line: 2, column: 2 });
  });
});
