import { JUMP_KINDS } from '../core/dig';
import type { JumpKindId } from '../core/dig';
import { keyFromWheel } from '../core/keys';
import { pitchRangeLabel } from '../core/pitch';
import type { PitchRange } from '../core/pitch';

/**
 * What the legend says. The words are the app's own: the names, marks and sentences of the five jumps
 * come from the same table the columns, the pills and the set builder read, so the legend can never
 * explain something else than the screens show.
 */

export interface LegendKind {
  id: JumpKindId;
  name: string;
  tag: string;
  sentence: string;
}

const RELATIVE_SENTENCE = 'Major to its minor, or minor to its major: same notes, another mood.';

/** The five jumps with their mark, name and one sentence. The relative sentence covers both ways. */
export function legendKinds(): LegendKind[] {
  const sample = keyFromWheel(8, 'minor');
  return JUMP_KINDS.map((k) => ({
    id: k.id,
    name: k.name,
    tag: k.tag,
    sentence: k.id === 'relative' ? RELATIVE_SENTENCE : k.why(sample),
  }));
}

export interface LegendLine {
  /** What the screen shows, set in the font it is shown in. */
  sample: string;
  text: string;
  /** The tone it carries on screen, so the legend draws it in the same colour. */
  tone?: 'warning' | 'danger' | 'ink';
}

/** The tempo line of a card. The range is the one picked in the header. */
export function tempoLegend(range: PitchRange): LegendLine[] {
  return [
    { sample: 'same tempo', text: 'No pitch needed: it already runs at the tempo of the middle track.' },
    { sample: 'pitch +2.1%', text: 'Set the pitch of the next record to this and it runs at the tempo of the middle track.' },
    { sample: 'half time, pitch +2.9%', text: 'It matches at half or double the tempo once pitched.' },
    { sample: `beyond ${pitchRangeLabel(range)}`, text: 'The pitch range picked in the header does not reach it.', tone: 'warning' },
    { sample: 'no BPM', text: 'The track has no BPM, so its tempo cannot be compared.', tone: 'warning' },
    { sample: 'dashed edge', text: 'A card off tempo has a dashed edge.' },
  ];
}

/** The numbers in a column head and the dots on its cards and rows. */
export function columnLegend(): LegendLine[] {
  return [
    { sample: '2 in tempo of 3', text: 'The tracks in this column that your pitch range reaches, of all of them.' },
    { sample: '+27 more', text: 'Cards that the "per column" setting leaves off the end of a column.' },
    { sample: 'hollow dot', text: 'A card you have not turned up yet.' },
    { sample: 'filled dot', text: 'A track in the list that you have uncovered on the Dig screen.' },
    { sample: 'x2', text: 'In the Set builder list: already in the set, this many times.' },
  ];
}

export interface LegendSetMark {
  mark: string;
  name: string;
  text: string;
  tone: 'pitched' | 'other' | 'clash' | 'unknown';
}

/** The marks between two tracks of a set that are not one of the five jumps. */
export const SET_MARKS: readonly LegendSetMark[] = [
  { mark: '~', name: 'Fits with pitch', text: 'The key or the tempo only works with a pitch change.', tone: 'pitched' },
  { mark: '~', name: 'Mixes', text: 'Another relation that blends.', tone: 'other' },
  { mark: '!', name: 'No direct fit', text: 'The key or the tempo clashes.', tone: 'clash' },
  { mark: '?', name: 'Fit unknown', text: 'The next track is not in this library.', tone: 'unknown' },
];

export const KEY_MARK_TEXT =
  'A ring with a tick where the key sits on the wheel: 1 at the top, running clockwise. A dot in the middle means a minor key.';

export const LIST_MARK_TEXT =
  'The same marks stand after a title in the track lists: the column that track falls in, seen from the selected track.';

export const COLUMN_ORDER_TEXT =
  'On Dig the five stand side by side in the order of the wheel. In a column the cards in tempo come first, by the smallest pitch they need, and the ones off tempo last.';

export const COLOUR_TEXT = 'Each jump keeps its colour on the pills, the cards, the lists, the wheel and the set.';

export const WHEEL_TEXT = 'On the Key wheel a key takes the colour of its jump from the selected track. A longer tick means more tracks.';
