// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { motionEnabled, setMotion, applyMotion, MOTION_KEY } from '../../src/charter/motion.js';

describe('motion setting', () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.motion;
  });

  it('is on by default', () => {
    expect(motionEnabled(window)).toBe(true);
  });

  it('remembers «off» on the device and marks the page', () => {
    setMotion(window, false);
    expect(localStorage.getItem(MOTION_KEY)).toBe('off');
    expect(document.documentElement.dataset.motion).toBe('off');
    expect(motionEnabled(window)).toBe(false);
    setMotion(window, true);
    expect(motionEnabled(window)).toBe(true);
    expect(document.documentElement.dataset.motion).toBe('on');
  });

  it('applyMotion marks the page from the stored choice', () => {
    localStorage.setItem(MOTION_KEY, 'off');
    applyMotion(window);
    expect(document.documentElement.dataset.motion).toBe('off');
  });

  it('works when storage is blocked', () => {
    const broken = { localStorage: { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } }, document };
    expect(motionEnabled(broken)).toBe(true);
    expect(() => setMotion(broken, false)).not.toThrow();
    expect(document.documentElement.dataset.motion).toBe('off');
  });
});
