import { describe, expect, it } from 'vitest';
import { TOAST_DURATION, TOAST_VISIBLE_TOASTS } from './toast';

describe('toast configuration', () => {
  it('caps the stack at three toasts with a four second lifetime', () => {
    expect(TOAST_VISIBLE_TOASTS).toBe(3);
    expect(TOAST_DURATION).toBe(4000);
  });
});
