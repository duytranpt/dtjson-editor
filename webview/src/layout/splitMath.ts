/** Pure split-view math, kept DOM-free so it can be unit tested. */

export type SplitOrientation = 'horizontal' | 'vertical';

export const DEFAULT_SPLIT_RATIO = 0.5;
export const MIN_SPLIT_RATIO = 0.15;
export const MAX_SPLIT_RATIO = 0.85;
export const KEYBOARD_STEP = 0.05;

/** Below this container width the panels stack vertically (tree on top). */
export const STACK_BREAKPOINT_PX = 640;

export function clampRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) {
    return DEFAULT_SPLIT_RATIO;
  }
  return Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, ratio));
}

export function orientationForWidth(width: number): SplitOrientation {
  return width < STACK_BREAKPOINT_PX ? 'vertical' : 'horizontal';
}

/**
 * Ratio of the first panel for a pointer at `pointer` inside a container that
 * starts at `start` and is `size` long on the active axis.
 */
export function ratioFromPointer(pointer: number, start: number, size: number): number {
  if (size <= 0) {
    return DEFAULT_SPLIT_RATIO;
  }
  return clampRatio((pointer - start) / size);
}

/** New ratio for a keyboard interaction on the divider, or undefined if the key is not handled. */
export function ratioForKey(ratio: number, key: string): number | undefined {
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowUp':
      return clampRatio(ratio - KEYBOARD_STEP);
    case 'ArrowRight':
    case 'ArrowDown':
      return clampRatio(ratio + KEYBOARD_STEP);
    case 'Home':
      return MIN_SPLIT_RATIO;
    case 'End':
      return MAX_SPLIT_RATIO;
    default:
      return undefined;
  }
}
