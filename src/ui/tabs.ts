export type Tab = 'dig' | 'wheel' | 'library' | 'records' | 'set' | 'report';

/** The order of the tabs: the digging tools first, then the library views, the set and the report. */
export const TABS: readonly { id: Tab; label: string }[] = [
  { id: 'dig', label: 'Dig' },
  { id: 'wheel', label: 'Key wheel' },
  { id: 'library', label: 'Library' },
  { id: 'records', label: 'Records' },
  { id: 'set', label: 'Set builder' },
  { id: 'report', label: 'Report' },
];
