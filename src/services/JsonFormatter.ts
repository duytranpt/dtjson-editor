import { type JsonSyntaxError, validateJson } from './JsonValidator';

/** Serializes a JSON value with the configured indentation (spaces). */
export function formatJson(value: unknown, indentation: number): string {
  const text = JSON.stringify(value, null, indentation);
  // JSON.stringify returns undefined for e.g. `undefined`; the tree never produces that,
  // but guard so callers always get a string.
  return text ?? 'null';
}

export type ReformatResult = { ok: true; text: string } | { ok: false; error: JsonSyntaxError };

/**
 * Re-serializes a whole JSON document. `indentation` 0 means minified.
 * Values and types are taken from JSON.parse, so the data is unchanged; only
 * whitespace changes. A trailing newline is kept if the document had one.
 */
export function reformatJsonText(text: string, indentation: number): ReformatResult {
  const result = validateJson(text);
  if (!result.valid) {
    return { ok: false, error: result.error };
  }
  const trailingNewline = /\r?\n$/.test(text) ? '\n' : '';
  return { ok: true, text: formatJson(result.value, indentation) + trailingNewline };
}
