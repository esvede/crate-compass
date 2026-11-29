import { describe, expect, it } from 'vitest';
import { TABS } from '../src/ui/tabs';

describe('the tab order', () => {
  it('puts the digging tools first, then the library views, the set and the report', () => {
    expect(TABS.map((t) => t.label)).toEqual(['Dig', 'Key wheel', 'Library', 'Records', 'Set builder', 'Report']);
  });

  it('has one id per tab', () => {
    expect(new Set(TABS.map((t) => t.id)).size).toBe(TABS.length);
  });
});
