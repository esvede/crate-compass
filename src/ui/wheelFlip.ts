/**
 * Turns the raw wheel events a pile receives into flips. A notched mouse sends one big delta per
 * click; a trackpad or a smoothly scrolling mouse sends dozens of small ones with a long tail. Flipping
 * once per event raced through the pile, so the deltas are added up and one card flips per notch,
 * with a short pause after each flip that swallows the tail of the same gesture.
 */

/** The distance of one wheel notch in pixels: a card flips for every notch's worth of delta. */
export const NOTCH_PX = 100;
/** After a flip the pile ignores the wheel for this long, so a momentum tail cannot flip again. */
export const FLIP_COOLDOWN_MS = 220;
/** A pause this long starts a new gesture: leftover delta from the old one is dropped. */
export const GESTURE_IDLE_MS = 300;

export interface WheelAccumulator {
  /** Feed one wheel event. Returns +1 or -1 when a card should flip, otherwise 0. */
  push: (deltaY: number, deltaMode: number, now: number) => -1 | 0 | 1;
  reset: () => void;
}

export function createWheelAccumulator(): WheelAccumulator {
  let sum = 0;
  let lastAt = Number.NEGATIVE_INFINITY;
  let lockedUntil = Number.NEGATIVE_INFINITY;

  return {
    push(deltaY, deltaMode, now) {
      const wasIdle = now - lastAt > GESTURE_IDLE_MS;
      lastAt = now;
      if (now < lockedUntil) return 0;
      if (wasIdle) sum = 0;
      const direction: -1 | 1 = deltaY < 0 ? -1 : 1;
      if (deltaY === 0) return 0;
      // Lines and pages (deltaMode 1 and 2) are already notches: one event is one flip.
      if (deltaMode !== 0) {
        sum = 0;
        lockedUntil = now + FLIP_COOLDOWN_MS;
        return direction;
      }
      if (sum !== 0 && Math.sign(sum) !== direction) sum = 0;
      sum += deltaY;
      if (Math.abs(sum) < NOTCH_PX) return 0;
      sum = 0;
      lockedUntil = now + FLIP_COOLDOWN_MS;
      return direction;
    },
    reset() {
      sum = 0;
      lastAt = Number.NEGATIVE_INFINITY;
      lockedUntil = Number.NEGATIVE_INFINITY;
    },
  };
}
