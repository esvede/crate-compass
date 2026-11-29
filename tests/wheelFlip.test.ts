import { describe, expect, it } from 'vitest';
import { createWheelAccumulator, FLIP_COOLDOWN_MS, GESTURE_IDLE_MS, NOTCH_PX } from '../src/ui/wheelFlip';

/** Feed a run of equal events, `gap` ms apart, and count the flips. */
function feed(events: number, deltaY: number, gap: number, deltaMode = 0, start = 1000) {
  const wheel = createWheelAccumulator();
  const flips: number[] = [];
  for (let i = 0; i < events; i++) {
    const step = wheel.push(deltaY, deltaMode, start + i * gap);
    if (step !== 0) flips.push(step);
  }
  return flips;
}

describe('wheel flips on a pile', () => {
  it('does not flip for twenty small events of 4px: that is 80px, less than a notch', () => {
    expect(feed(20, 4, 16)).toEqual([]);
  });

  it('flips once for a notch of 100px', () => {
    expect(feed(1, NOTCH_PX, 0)).toEqual([1]);
  });

  it('flips once for many small events that add up to a notch, then waits', () => {
    // 30 events of 10px over 300ms is 300px of delta, but the pause after a flip swallows the rest of the gesture.
    const flips = feed(30, 10, 10);
    expect(flips.length).toBeLessThanOrEqual(2);
    expect(flips[0]).toBe(1);
  });

  it('flips at most once per cooldown however hard the wheel is spun', () => {
    const wheel = createWheelAccumulator();
    let count = 0;
    for (let t = 0; t < 1000; t += 5) if (wheel.push(120, 0, t) !== 0) count += 1;
    expect(count).toBeLessThanOrEqual(Math.ceil(1000 / FLIP_COOLDOWN_MS));
  });

  it('flips backwards for a negative delta', () => {
    expect(feed(1, -NOTCH_PX, 0)).toEqual([-1]);
  });

  it('one event of a line or page wheel is one flip, whatever its size', () => {
    expect(feed(1, 3, 0, 1)).toEqual([1]);
    expect(feed(1, -1, 0, 2)).toEqual([-1]);
  });

  it('drops the leftover of a gesture after a pause', () => {
    const wheel = createWheelAccumulator();
    expect(wheel.push(80, 0, 0)).toBe(0);
    // 80px left over, then a long pause: a new gesture starts from zero, so 30px more is no flip.
    expect(wheel.push(30, 0, GESTURE_IDLE_MS + 50)).toBe(0);
  });

  it('keeps the leftover while the gesture goes on', () => {
    const wheel = createWheelAccumulator();
    expect(wheel.push(60, 0, 0)).toBe(0);
    expect(wheel.push(60, 0, 20)).toBe(1);
  });

  it('starts over when the direction changes', () => {
    const wheel = createWheelAccumulator();
    expect(wheel.push(80, 0, 0)).toBe(0);
    expect(wheel.push(-30, 0, 20)).toBe(0);
    expect(wheel.push(-50, 0, 40)).toBe(0);
    expect(wheel.push(-30, 0, 60)).toBe(-1);
  });

  it('ignores a wheel event with no vertical delta', () => {
    expect(feed(10, 0, 10)).toEqual([]);
  });
});
