import { locateJsonSyntaxError } from './JsonSyntaxLocator';

/** Shared by the Extension Host and the Webview: no runtime imports besides pure modules. */
export interface JsonSyntaxError {
  message: string;
  /** 1-based line, when the position is known. */
  line?: number;
  /** 1-based column, when the position is known. */
  column?: number;
  /** 0-based UTF-16 offset, when known. */
  position?: number;
}

export type JsonValidationResult = { valid: true; value: unknown } | { valid: false; error: JsonSyntaxError };

/** Parses with native JSON.parse; on failure reports a readable message with line/column. */
export function validateJson(text: string): JsonValidationResult {
  try {
    return { valid: true, value: JSON.parse(text) as unknown };
  } catch (nativeError) {
    const location = locateJsonSyntaxError(text);
    if (!location) {
      return { valid: false, error: { message: nativeError instanceof Error ? nativeError.message : String(nativeError) } };
    }
    const { line, column } = offsetToLineColumn(text, location.position);
    return { valid: false, error: { message: location.message, line, column, position: location.position } };
  }
}

/** Human readable one-liner, e.g. "Unexpected '}' at line 4, column 1". */
export function describeJsonError(error: JsonSyntaxError): string {
  return error.line !== undefined && error.column !== undefined
    ? `${error.message} at line ${error.line}, column ${error.column}`
    : error.message;
}

export function offsetToLineColumn(text: string, offset: number): { line: number; column: number } {
  let line = 1;
  let lineStart = 0;
  for (let index = 0; index < offset && index < text.length; index++) {
    if (text.charCodeAt(index) === 10 /* \n */) {
      line++;
      lineStart = index + 1;
    }
  }
  return { line, column: offset - lineStart + 1 };
}
