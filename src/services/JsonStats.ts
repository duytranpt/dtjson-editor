/** Structural statistics shown in the status bar. */
export interface JsonStats {
  objects: number;
  arrays: number;
  /** Keys across all objects. */
  properties: number;
  /** Elements across all arrays. */
  items: number;
}

/** Counts objects, arrays, properties and items. Iterative, so deep nesting cannot overflow the stack. */
export function computeJsonStats(value: unknown): JsonStats {
  const stats: JsonStats = { objects: 0, arrays: 0, properties: 0, items: 0 };
  const stack: unknown[] = [value];
  while (stack.length > 0) {
    const current = stack.pop();
    if (Array.isArray(current)) {
      stats.arrays++;
      stats.items += current.length;
      for (const item of current) stack.push(item);
    } else if (typeof current === 'object' && current !== null) {
      stats.objects++;
      const values = Object.values(current);
      stats.properties += values.length;
      for (const item of values) stack.push(item);
    }
  }
  return stats;
}

/** Line count as editors display it (a trailing newline starts an empty last line). */
export function countLines(text: string): number {
  let lines = 1;
  for (let index = 0; index < text.length; index++) {
    if (text.charCodeAt(index) === 10) lines++;
  }
  return lines;
}
