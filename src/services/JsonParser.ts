import { locateJsonSyntaxError } from './JsonSyntaxLocator';

/**
 * Native JSON parser whose errors always carry "at position N".
 *
 * Passed to vanilla-jsoneditor as its `parser`: the library extracts the
 * position from that phrase to show "line X column Y" and to place the error
 * marker. Native V8 messages often omit the position (the library would then
 * mark line 1), so the position comes from the shared syntax locator instead.
 */
export const locatingJsonParser = {
  parse(text: string, reviver?: ((this: unknown, key: string, value: unknown) => unknown) | null): unknown {
    try {
      return JSON.parse(text, reviver ?? undefined) as unknown;
    } catch (error) {
      const location = locateJsonSyntaxError(text);
      if (location) {
        throw new SyntaxError(`${location.message} at position ${location.position}`);
      }
      throw error;
    }
  },
  stringify: JSON.stringify,
};
