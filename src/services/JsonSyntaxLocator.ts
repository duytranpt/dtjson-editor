/**
 * Locates the first syntax error in a JSON text.
 *
 * Only used after `JSON.parse` has already failed: native error messages differ
 * between V8 versions (Node vs. the VS Code webview) and often omit the
 * position, so this strict scanner provides a stable message and offset.
 */
export interface JsonSyntaxErrorLocation {
  /** UTF-16 offset of the offending character (text.length for "unexpected end"). */
  position: number;
  message: string;
}

class LocatedError extends Error {
  constructor(
    readonly position: number,
    message: string,
  ) {
    super(message);
  }
}

export function locateJsonSyntaxError(text: string): JsonSyntaxErrorLocation | undefined {
  try {
    new Scanner(text).scanDocument();
    return undefined;
  } catch (error) {
    if (error instanceof LocatedError) {
      return { position: error.position, message: error.message };
    }
    // e.g. RangeError for pathological nesting depth: no location available.
    return undefined;
  }
}

class Scanner {
  private index = 0;

  constructor(private readonly text: string) {}

  scanDocument(): void {
    this.skipWhitespace();
    this.scanValue();
    this.skipWhitespace();
    if (this.index < this.text.length) {
      this.fail(`Unexpected ${this.describeCurrent()} after the JSON value`);
    }
  }

  private scanValue(): void {
    const char = this.text[this.index];
    switch (char) {
      case '{':
        return this.scanObject();
      case '[':
        return this.scanArray();
      case '"':
        return this.scanString();
      case 't':
        return this.scanLiteral('true');
      case 'f':
        return this.scanLiteral('false');
      case 'n':
        return this.scanLiteral('null');
      default:
        if (char === '-' || isDigit(char)) {
          return this.scanNumber();
        }
        this.fail(char === undefined ? 'Unexpected end of JSON input' : `Unexpected ${this.describeCurrent()}`);
    }
  }

  private scanObject(): void {
    this.index++; // {
    this.skipWhitespace();
    if (this.text[this.index] === '}') {
      this.index++;
      return;
    }
    for (;;) {
      this.skipWhitespace();
      if (this.text[this.index] !== '"') {
        this.fail(`Expected a property name in double quotes but found ${this.describeCurrent()}`);
      }
      this.scanString();
      this.skipWhitespace();
      this.expect(':', `Expected ':' after the property name but found ${this.describeCurrent()}`);
      this.skipWhitespace();
      this.scanValue();
      this.skipWhitespace();
      const char = this.text[this.index];
      if (char === '}') {
        this.index++;
        return;
      }
      if (char !== ',') {
        this.fail(`Expected ',' or '}' but found ${this.describeCurrent()}`);
      }
      this.index++;
      this.skipWhitespace();
      if (this.text[this.index] === '}') {
        this.fail('Trailing comma is not allowed in JSON');
      }
    }
  }

  private scanArray(): void {
    this.index++; // [
    this.skipWhitespace();
    if (this.text[this.index] === ']') {
      this.index++;
      return;
    }
    for (;;) {
      this.skipWhitespace();
      this.scanValue();
      this.skipWhitespace();
      const char = this.text[this.index];
      if (char === ']') {
        this.index++;
        return;
      }
      if (char !== ',') {
        this.fail(`Expected ',' or ']' but found ${this.describeCurrent()}`);
      }
      this.index++;
      this.skipWhitespace();
      if (this.text[this.index] === ']') {
        this.fail('Trailing comma is not allowed in JSON');
      }
    }
  }

  private scanString(): void {
    const start = this.index;
    this.index++; // opening quote
    for (;;) {
      const char = this.text[this.index];
      if (char === undefined) {
        this.index = start;
        this.fail('Unterminated string');
      }
      if (char === '"') {
        this.index++;
        return;
      }
      if (char === '\\') {
        this.scanEscape();
        continue;
      }
      if (char.charCodeAt(0) < 0x20) {
        this.fail('Control characters must be escaped inside strings');
      }
      this.index++;
    }
  }

  private scanEscape(): void {
    const escaped = this.text[this.index + 1];
    if (escaped !== undefined && '"\\/bfnrt'.includes(escaped)) {
      this.index += 2;
      return;
    }
    if (escaped === 'u') {
      const hex = this.text.slice(this.index + 2, this.index + 6);
      if (/^[0-9a-fA-F]{4}$/.test(hex)) {
        this.index += 6;
        return;
      }
    }
    this.fail('Invalid escape sequence in string');
  }

  private scanNumber(): void {
    const match = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(this.text.slice(this.index));
    if (!match) {
      this.fail('Invalid number');
    }
    this.index += match[0].length;
    // Catch things like `01` or `1.` that the regex stops short of.
    const next = this.text[this.index];
    if (next !== undefined && (isDigit(next) || next === '.' || next === 'e' || next === 'E')) {
      this.fail('Invalid number');
    }
  }

  private scanLiteral(literal: 'true' | 'false' | 'null'): void {
    if (this.text.startsWith(literal, this.index)) {
      this.index += literal.length;
      return;
    }
    this.fail(`Unexpected ${this.describeCurrent()}`);
  }

  private expect(char: string, message: string): void {
    if (this.text[this.index] !== char) {
      this.fail(message);
    }
    this.index++;
  }

  private skipWhitespace(): void {
    while (this.index < this.text.length && ' \t\n\r'.includes(this.text[this.index] as string)) {
      this.index++;
    }
  }

  private describeCurrent(): string {
    const char = this.text[this.index];
    if (char === undefined) return 'end of input';
    if (char.charCodeAt(0) < 0x20) return `control character U+${char.charCodeAt(0).toString(16).padStart(4, '0')}`;
    return `'${char}'`;
  }

  private fail(message: string): never {
    throw new LocatedError(this.index, message);
  }
}

function isDigit(char: string | undefined): boolean {
  return char !== undefined && char >= '0' && char <= '9';
}
