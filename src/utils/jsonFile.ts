/** True when the path points to a `.json` file (case-insensitive). */
export function isJsonPath(path: string): boolean {
  return path.toLowerCase().endsWith('.json');
}
