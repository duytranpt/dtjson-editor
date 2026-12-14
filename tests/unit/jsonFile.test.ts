import { describe, expect, it } from 'vitest';
import { isJsonPath } from '../../src/utils/jsonFile';

describe('isJsonPath', () => {
  it.each(['/a/b.json', '/a/B.JSON', 'package.json'])('accepts %s', (path) => {
    expect(isJsonPath(path)).toBe(true);
  });

  it.each(['/a/b.jsonc', '/a/b.json.bak', '/a/json', '/a/b.txt', ''])('rejects %s', (path) => {
    expect(isJsonPath(path)).toBe(false);
  });
});
