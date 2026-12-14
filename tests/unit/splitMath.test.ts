import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SPLIT_RATIO,
  KEYBOARD_STEP,
  MAX_SPLIT_RATIO,
  MIN_SPLIT_RATIO,
  STACK_BREAKPOINT_PX,
  clampRatio,
  orientationForWidth,
  ratioForKey,
  ratioFromPointer,
} from '../../webview/src/layout/splitMath';

describe('clampRatio', () => {
  it('keeps ratios inside the allowed range', () => {
    expect(clampRatio(0.4)).toBe(0.4);
    expect(clampRatio(0)).toBe(MIN_SPLIT_RATIO);
    expect(clampRatio(1)).toBe(MAX_SPLIT_RATIO);
  });

  it('falls back to the default for non-finite input (e.g. corrupt persisted state)', () => {
    expect(clampRatio(Number.NaN)).toBe(DEFAULT_SPLIT_RATIO);
    expect(clampRatio(Number.POSITIVE_INFINITY)).toBe(DEFAULT_SPLIT_RATIO);
  });
});

describe('orientationForWidth', () => {
  it('stacks panels below the breakpoint', () => {
    expect(orientationForWidth(STACK_BREAKPOINT_PX - 1)).toBe('vertical');
    expect(orientationForWidth(STACK_BREAKPOINT_PX)).toBe('horizontal');
  });
});

describe('ratioFromPointer', () => {
  it('converts a pointer position into a clamped ratio', () => {
    expect(ratioFromPointer(300, 100, 800)).toBe(0.25);
    expect(ratioFromPointer(100, 100, 800)).toBe(MIN_SPLIT_RATIO);
    expect(ratioFromPointer(5000, 100, 800)).toBe(MAX_SPLIT_RATIO);
  });

  it('returns the default for an empty container', () => {
    expect(ratioFromPointer(10, 0, 0)).toBe(DEFAULT_SPLIT_RATIO);
  });
});

describe('ratioForKey', () => {
  it('steps with arrow keys on both axes', () => {
    expect(ratioForKey(0.5, 'ArrowLeft')).toBeCloseTo(0.5 - KEYBOARD_STEP);
    expect(ratioForKey(0.5, 'ArrowUp')).toBeCloseTo(0.5 - KEYBOARD_STEP);
    expect(ratioForKey(0.5, 'ArrowRight')).toBeCloseTo(0.5 + KEYBOARD_STEP);
    expect(ratioForKey(0.5, 'ArrowDown')).toBeCloseTo(0.5 + KEYBOARD_STEP);
  });

  it('jumps to the limits with Home/End and never leaves the range', () => {
    expect(ratioForKey(0.5, 'Home')).toBe(MIN_SPLIT_RATIO);
    expect(ratioForKey(0.5, 'End')).toBe(MAX_SPLIT_RATIO);
    expect(ratioForKey(MIN_SPLIT_RATIO, 'ArrowLeft')).toBe(MIN_SPLIT_RATIO);
  });

  it('ignores unrelated keys', () => {
    expect(ratioForKey(0.5, 'Enter')).toBeUndefined();
  });
});
