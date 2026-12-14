import { describe, expect, it } from 'vitest';
import { locatingJsonParser } from '../../src/services/JsonParser';

describe('locatingJsonParser', () => {
  it('parses like JSON.parse, including revivers', () => {
    expect(locatingJsonParser.parse('{"a":[1,2]}')).toEqual({ a: [1, 2] });
    expect(locatingJsonParser.parse('{"a":1}', (_key, value) => (typeof value === 'number' ? value * 2 : value))).toEqual({ a: 2 });
  });

  it('throws a SyntaxError whose message has the "at position N" phrase the editor library reads', () => {
    expect(() => locatingJsonParser.parse('{\n  "age":\n}')).toThrowError(new SyntaxError("Unexpected '}' at position 11"));
  });

  it('stringifies with native JSON.stringify', () => {
    expect(locatingJsonParser.stringify({ a: 1 }, null, 2)).toBe('{\n  "a": 1\n}');
  });
});
