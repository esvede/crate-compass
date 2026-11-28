import { describe, expect, it } from 'vitest';
import { clampPitch, readPitchOnLeave, readPitchWhileTyping, showPitch } from '../src/ui/pitchInput';

describe('reading a pitch while it is typed', () => {
  it('waits on every state that is not a number yet', () => {
    for (const half of ['', ' ', '-', '+', '.', '-.', '-3.', '4,', 'abc', '1e', '--3']) {
      expect(readPitchWhileTyping(half), JSON.stringify(half)).toBeNull();
    }
  });

  it('reads a finished number, with a point or a comma', () => {
    expect(readPitchWhileTyping('-3')).toBe(-3);
    expect(readPitchWhileTyping('-3.3')).toBe(-3.3);
    expect(readPitchWhileTyping('4,5')).toBe(4.5);
    expect(readPitchWhileTyping('+2')).toBe(2);
    expect(readPitchWhileTyping('.5')).toBe(0.5);
  });

  it('reads what is left in the field when it is left', () => {
    expect(readPitchOnLeave('-3.')).toBe(-3);
    expect(readPitchOnLeave('4,')).toBe(4);
    expect(readPitchOnLeave('-')).toBeNull();
    expect(readPitchOnLeave('')).toBeNull();
  });

  it('shows and clamps to one decimal inside the fader range', () => {
    expect(showPitch(-3.3)).toBe('-3.3');
    expect(showPitch(4.0)).toBe('4');
    expect(showPitch(-0.01)).toBe('0');
    expect(clampPitch(15, 10)).toBe(10);
    expect(clampPitch(-12.34, 16)).toBe(-12.3);
  });
});
