import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Dispatch, StateUpdater } from 'preact/hooks';
import type { JSX } from 'preact';
import { formatKey, transpose } from '../core/keys';
import type { KeyNotation } from '../core/keys';
import { BETWEEN_KEYS_CENTS, formatPitch, keyAtPitch, pitchRangeLabel } from '../core/pitch';
import type { PitchRange } from '../core/pitch';
import { applyManualEditToLibrary } from '../core/trackEdit';
import type { ManualEdit } from '../core/trackEdit';
import {
  ALL_KIND_IDS,
  ALL_PER_PILE,
  buildPiles,
  isInTempo,
  JUMP_KINDS,
  kindBetween,
} from '../core/dig';
import type { DigCard, JumpKind, JumpKindId, Pile, TempoFilter } from '../core/dig';
import type { Library, Track } from '../core/types';
import { keyShiftText, tempoText } from './digText';
import { plural } from './format';
import { clampPitch, readPitchOnLeave, readPitchWhileTyping, showPitch } from './pitchInput';
import { DEFAULT_DIG_SETTINGS, loadDigSettings, saveDigSettings } from './digSettings';
import type { DigSettings } from './digSettings';
import { KeyGlyph } from './Key';
import type { PickerFilter } from './pickerList';
import { Split } from './Split';
import { ManualEntry, recordNames, vinylSummary } from './TrackEdit';
import { TrackPicker } from './TrackPicker';
import { stepTrail, trailView } from './trail';
import { LOW_SCREEN_QUERY, PHONE_QUERY, REDUCED_MOTION_QUERY, TOUCH_QUERY, useMediaQuery } from './useMediaQuery';
import { createWheelAccumulator } from './wheelFlip';

/**
 * The Dig screen: one track in the middle, and everything that fits after it in five piles, one per
 * kind of jump, each on the spot of that jump around the wheel. Flipping a pile is digging through
 * a crate; clicking a card makes it the new middle and the old one steps back into the trail.
 *
 * Where a pile sits and which way it opens are one decision, taken here once:
 *
 *     down     same      up        row 1: down, same, up
 *               centre             row 2: the centre, in the middle column
 *     relative           boost     row 3: relative, boost
 *
 * Clockwise from the top that is same, up, boost, relative, down: the order of the jumps around the
 * wheel. Every pile but "same" fans downward into a cell that is deliberately left empty, so a fan
 * never covers the centre or another pile; "same" fans upward for the same reason.
 *
 * A low screen (a laptop at 1366x768) cannot spare the room above the table that the upward fan
 * needs, nor the room under the bottom row that a downward fan needs, and still show all five piles.
 * There the table starts right under the counters and "same" still fans upward: for as long as the
 * pointer is on it the fan lies over the counters, which is better than lying over the middle
 * track. The two piles of the bottom row fan upward too, into the empty cells beside the middle.
 */

interface Place {
  row: number;
  column: number;
  /** 1: the pile opens downward and its header sits above it. -1: the other way round. */
  direction: 1 | -1;
  justify: 'start' | 'center' | 'end';
}

const PLACES: Record<JumpKindId, Place> = {
  down: { row: 1, column: 1, direction: 1, justify: 'end' },
  same: { row: 1, column: 2, direction: -1, justify: 'center' },
  up: { row: 1, column: 3, direction: 1, justify: 'start' },
  relative: { row: 3, column: 1, direction: 1, justify: 'end' },
  boost: { row: 3, column: 3, direction: 1, justify: 'start' },
};

/** Cards in a pile at rest, and in a fanned-open pile. Deeper ones are there but not drawn. */
const VISIBLE_STACKED = 7;
const VISIBLE_FANNED = 5;
/** How far apart the cards sit when a pile is fanned open, in px. */
const FAN_STEP = 30;
/**
 * The one pile that opens upward has no empty cell to open into: it opens into room the table keeps
 * free above it. Fewer cards a little closer together keep that room small, and every title still
 * shows above the card in front of it.
 */
const VISIBLE_FANNED_UP = 4;
const FAN_STEP_UP = 26;
/** The room the table keeps above its top row, so the upward fan never leaves the table. */
export const FAN_UP_REACH = (VISIBLE_FANNED_UP - 1) * FAN_STEP_UP;
const FLIP_MS = 450;
/** How many steps of the trail show as chips; the older ones fold into one "+N" chip. */
const TRAIL_VISIBLE = 5;
const TRAIL_VISIBLE_PHONE = 3;
const SPRING = 'cubic-bezier(.2,.8,.2,1)';

/** Which way a pile opens: down on a phone, otherwise the way its place on the table leaves room. */
function pileDirection(kind: JumpKindId, phone: boolean, low: boolean): 1 | -1 {
  if (phone) return 1;
  return low && PLACES[kind].row === 3 ? -1 : PLACES[kind].direction;
}

/** The room the table keeps under its bottom row, so a fan there never runs over the footer. */
const FAN_DOWN_REACH = (VISIBLE_FANNED - 1) * FAN_STEP + 22;

function visibleFanned(direction: number): number {
  return direction === -1 ? VISIBLE_FANNED_UP : VISIBLE_FANNED;
}

function cardTransform(depth: number, fanned: boolean, direction: number): string {
  if (fanned) return `translate(0px, ${(depth * (direction === -1 ? FAN_STEP_UP : FAN_STEP) * direction).toFixed(1)}px)`;
  const tilt = depth === 0 ? 0 : ((depth * 37) % 5) - 2;
  return `translate(${(depth * 1.5).toFixed(1)}px, ${(depth * 4 * direction).toFixed(1)}px) rotate(${tilt}deg) scale(${(1 - depth * 0.014).toFixed(3)})`;
}

/** The three hints, worded for a pointer and keyboard, and for a finger: a phone has no hover and no arrow keys. */
const HINTS = {
  pointer: [
    'Click any track in the list. It lands in the middle, and five piles grow around it, one per jump on the wheel.',
    'Scroll, drag or use the arrow keys on a pile to flip through it like records in a bin. Hover it to fan it open.',
    'Click a card to make it the new middle. The trail at the top takes you back, and so does Backspace.',
  ],
  touch: [
    'Tap any track in the list. It lands in the middle, and the tracks that fit fall into piles, one per jump on the wheel.',
    'Drag a pile up or down to flip through it like records in a bin. Tap its header to fan it open.',
    'Tap a card to make it the new middle. The trail at the top takes you back.',
  ],
} as const;

export const ALL_HINTS: readonly number[] = [0, 1, 2];

/**
 * What a dig remembers while the DJ looks at another tab: the route so far, the hints still open
 * and the cards already met. The workspace owns it, so a tab switch does not wipe it.
 */
export interface DigSession {
  trail: string[];
  hints: readonly number[];
  uncovered: ReadonlySet<string>;
  /** The pitch set for playing without key lock, in percent. */
  pitch: number;
}

export function newDigSession(): DigSession {
  return { trail: [], hints: [0], uncovered: new Set<string>(), pitch: 0 };
}

export function DigView(props: {
  library: Library;
  notation: KeyNotation;
  selectedId: string | null;
  onSelect: (id: string) => void;
  session: DigSession;
  onSession: Dispatch<StateUpdater<DigSession>>;
  pitchRange: PitchRange;
  onLibraryChange: (library: Library) => void;
  filter: PickerFilter;
  onFilter: (filter: PickerFilter) => void;
}): JSX.Element {
  const { library, notation, session, onSession } = props;
  const phone = useMediaQuery(PHONE_QUERY);
  const low = useMediaQuery(LOW_SCREEN_QUERY);
  const reduced = useMediaQuery(REDUCED_MOTION_QUERY);
  const touch = useMediaQuery(TOUCH_QUERY);
  const hints = touch ? HINTS.touch : HINTS.pointer;

  const [settings, setSettings] = useState<DigSettings>(loadDigSettings);
  const [tempoFilter, setTempoFilter] = useState<TempoFilter>('all');
  const [offsets, setOffsets] = useState<Record<string, number>>({});
  const [fanned, setFanned] = useState<JumpKindId | null>(null);
  const [activeKind, setActiveKind] = useState<JumpKindId>('same');
  const [justFound, setJustFound] = useState<string | null>(null);
  const ringTimer = useRef<number | null>(null);
  const { trail, uncovered, hints: hintsShown } = session;
  const setTrail = (next: (t: string[]) => string[]): void => onSession((s) => ({ ...s, trail: next(s.trail) }));
  const setUncovered = (next: (seen: ReadonlySet<string>) => ReadonlySet<string>): void =>
    onSession((s) => ({ ...s, uncovered: next(s.uncovered) }));
  const setHintsShown = (next: (shown: readonly number[]) => readonly number[]): void =>
    onSession((s) => ({ ...s, hints: next(s.hints) }));
  /** Set when a dig starts on a phone, so the new middle is scrolled into view once it is drawn. */
  const scrollToCentre = useRef(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** The list of the older steps behind the "+N" chip. */
  const [moreOpen, setMoreOpen] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const centreRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<SVGPathElement>(null);
  /** The card that is on its way to the centre, so the arrival can be animated after the render. */
  const flight = useRef<{ from: DOMRect; title: string; kind: JumpKindId; oldTitle: DOMRect | null; oldText: string } | null>(null);

  const currentId = trail.length > 0 ? (trail[trail.length - 1] as string) : null;
  const byId = useMemo(() => new Map(library.tracks.map((t) => [t.id, t])), [library]);
  const current = currentId === null ? null : (byId.get(currentId) ?? null);
  const editRef = useRef<HTMLDialogElement>(null);

  // A track picked on another tab (the library list, the records view, the wheel) starts a new dig here.
  useEffect(() => {
    if (props.selectedId === null || props.selectedId === currentId) return;
    setTrail((t) => stepTrail(t, props.selectedId as string, true));
  }, [props.selectedId]);

  // Without key lock the fader moves the key and the tempo together: the piles are dug around the
  // key and tempo the record really plays at, not the ones in the catalogue.
  const pitch = settings.noKeyLock ? session.pitch : 0;
  const pitched = current?.key && settings.noKeyLock ? keyAtPitch(current.key, pitch) : null;
  const digFrom: Track | null =
    current && pitched && pitch !== 0
      ? { ...current, key: pitched.key, ...(current.bpm !== undefined ? { bpm: current.bpm * (1 + pitch / 100) } : {}) }
      : current;

  // A narrower fader cannot keep a pitch that only a wider one reaches.
  useEffect(() => {
    if (Math.abs(session.pitch) > props.pitchRange) {
      onSession((s) => ({ ...s, pitch: Math.max(-props.pitchRange, Math.min(props.pitchRange, s.pitch)) }));
    }
  }, [props.pitchRange]);

  const saveEdit = (edit: ManualEdit): void => {
    if (current) props.onLibraryChange(applyManualEditToLibrary(library, current.id, edit));
  };

  const kinds = useMemo(
    () => (phone ? ALL_KIND_IDS.filter((id) => settings.kinds.includes(id) && id === activeKind) : settings.kinds),
    [phone, settings.kinds, activeKind],
  );

  const piles = useMemo(
    () => buildPiles(digFrom, library.tracks, { kinds, range: props.pitchRange, maxPerPile: settings.maxPerPile, tempoFilter }),
    [current, library, kinds, props.pitchRange, settings.maxPerPile, tempoFilter, pitch],
  );

  // The counters are about the whole hand, not about the pile that happens to be on screen on a
  // phone, so they are counted over every kind the DJ left switched on.
  const allPiles = useMemo(
    () =>
      phone
        ? buildPiles(digFrom, library.tracks, {
            kinds: settings.kinds,
            range: props.pitchRange,
            maxPerPile: settings.maxPerPile,
            tempoFilter,
          })
        : piles,
    [phone, piles, current, library, settings, props.pitchRange, tempoFilter, pitch],
  );
  // Which pile each track of the list falls in, so its row carries the colour and tag of that pile.
  const fit = useMemo(() => {
    const map = new Map<string, JumpKind>();
    for (const pile of allPiles) for (const card of pile.all) map.set(card.track.id, pile.kind);
    return map;
  }, [allPiles]);
  const totals = useMemo(
    () => ({
      all: allPiles.reduce((sum, p) => sum + p.all.length, 0),
      in: allPiles.reduce((sum, p) => sum + p.inTempo.length, 0),
      off: allPiles.reduce((sum, p) => sum + p.offTempo.length, 0),
    }),
    [allPiles],
  );

  const update = (next: DigSettings): void => {
    setSettings(next);
    saveDigSettings(next);
    if (!next.kinds.includes(activeKind)) setActiveKind(next.kinds[0] as JumpKindId);
  };

  const uncover = (id: string): void => {
    if (uncovered.has(id)) return;
    setUncovered((seen) => {
      if (seen.has(id)) return seen;
      const next = new Set(seen);
      next.add(id);
      return next;
    });
    // The short ring that says "you had not met this one yet": a class that clears itself.
    setJustFound(id);
    if (ringTimer.current !== null) clearTimeout(ringTimer.current);
    ringTimer.current = setTimeout(() => setJustFound(null), 950) as unknown as number;
  };

  useEffect(
    () => () => {
      if (ringTimer.current !== null) clearTimeout(ringTimer.current);
    },
    [],
  );

  const dismissHint = (index: number): void => setHintsShown((shown) => shown.filter((n) => n !== index));

  /**
   * Dig from a track. A card of a pile extends the trail; a track from the list starts a new one.
   * The same track twice in a row is no step at all.
   */
  const dig = (track: Track, fromCard: HTMLElement | null, kind: JumpKindId | null, fresh = false): void => {
    if (track.id === currentId) return;
    if (fromCard && kind && !reduced) {
      const title = centreRef.current?.querySelector('.dig-centre-title');
      flight.current = {
        // The face of the card, not its button: in an open fan the button is only the strip that shows.
        from: (fromCard.querySelector('.dig-card-in') ?? fromCard).getBoundingClientRect(),
        title: track.title,
        kind,
        oldTitle: title ? title.getBoundingClientRect() : null,
        oldText: title?.textContent ?? '',
      };
    }
    setTrail((t) => stepTrail(t, track.id, fresh));
    setMoreOpen(false);
    setOffsets({});
    setFanned(null);
    uncover(track.id);
    props.onSelect(track.id);
    if (phone) scrollToCentre.current = true;
    setHintsShown((shown) => (shown.includes(0) ? [1, 2] : shown.filter((n) => n !== 2)));
  };

  const goBackTo = (index: number): void => {
    if (index < 0 || index >= trail.length) return;
    setMoreOpen(false);
    setTrail((t) => t.slice(0, index + 1));
    setOffsets({});
    setFanned(null);
    const id = trail[index];
    if (id !== undefined) props.onSelect(id);
  };

  const flip = (pile: Pile, direction: number): void => {
    const size = pile.shown.length;
    if (size < 2) return;
    const before = ((offsets[pile.kind.id] ?? 0) % size + size) % size;
    const movingDepth = direction > 0 ? 0 : size - 1;
    const movingCard = pile.shown[(movingDepth + before) % size];
    setOffsets((o) => ({ ...o, [pile.kind.id]: (o[pile.kind.id] ?? 0) + direction }));
    const landing = pile.shown[((direction > 0 ? 1 : size - 1) + before) % size];
    if (landing) uncover(landing.track.id);
    if (!movingCard || reduced) return;
    const dir = pileDirection(pile.kind.id, phone, low);
    const open = fanned === pile.kind.id;
    const node = stageRef.current?.querySelector<HTMLElement>(
      `[data-pile="${pile.kind.id}"] [data-card="${CSS.escape(movingCard.track.id)}"]`,
    );
    if (!node) return;
    const from = cardTransform(movingDepth, open, dir);
    const to = cardTransform(direction > 0 ? size - 1 : 0, open, dir);
    const lift = -dir * (open ? 24 : 44);
    node.animate(
      [
        { transform: from, offset: 0 },
        { transform: `translate(${direction > 0 ? 18 : -18}px, ${lift}px) rotate(${direction > 0 ? 5 : -5}deg) scale(1.05)`, offset: 0.45 },
        { transform: to, offset: 1 },
      ],
      { duration: FLIP_MS, easing: SPRING },
    );
    dismissHint(1);
  };

  // The line from the centre to the pile under the pointer: one soft line, and none at rest.
  useLayoutEffect(() => {
    const path = lineRef.current;
    const stage = stageRef.current;
    const centre = centreRef.current;
    if (!path || !stage || !centre) return;
    const pile = fanned === null ? null : stage.querySelector(`[data-pile="${fanned}"]`);
    if (!pile || phone) {
      path.removeAttribute('d');
      return;
    }
    const base = stage.getBoundingClientRect();
    const c = centre.getBoundingClientRect();
    const p = pile.getBoundingClientRect();
    const cx = c.left - base.left + c.width / 2;
    const cy = c.top - base.top + c.height / 2;
    const px = p.left - base.left + p.width / 2;
    const py = p.top - base.top + p.height / 2;
    const dx = px - cx;
    const dy = py - cy;
    const length = Math.hypot(dx, dy) || 1;
    const start = Math.min(length * 0.4, 150);
    const end = Math.max(start, length - Math.min(p.width, p.height) * 0.62);
    path.setAttribute(
      'd',
      `M${(cx + (dx / length) * start).toFixed(1)} ${(cy + (dy / length) * start).toFixed(1)} L${(cx + (dx / length) * end).toFixed(1)} ${(cy + (dy / length) * end).toFixed(1)}`,
    );
    path.style.setProperty('--kind-colour', `var(--kind-${fanned})`);
  }, [fanned, phone, currentId, piles]);

  // The card that was clicked flies to the centre, and the title it replaces flies to the trail.
  useLayoutEffect(() => {
    const plan = flight.current;
    flight.current = null;
    if (!plan || reduced) return;
    const target = centreRef.current?.querySelector<HTMLElement>('.dig-centre-title');
    if (!target) return;
    const to = target.getBoundingClientRect();
    const ghost = document.createElement('div');
    ghost.className = 'dig-flyer';
    ghost.textContent = plan.title;
    ghost.style.setProperty('--kind-colour', `var(--kind-${plan.kind})`);
    Object.assign(ghost.style, {
      left: `${plan.from.left}px`,
      top: `${plan.from.top}px`,
      width: `${plan.from.width}px`,
      height: `${plan.from.height}px`,
    });
    document.body.appendChild(ghost);
    target.style.opacity = '0';
    const scaleY = Math.max(0.5, Math.min(4, to.height / plan.from.height));
    const run = ghost.animate(
      [
        { transform: 'none', opacity: 1 },
        {
          transform: `translate(${to.left - plan.from.left}px, ${to.top - plan.from.top}px) scale(${(to.width / plan.from.width).toFixed(3)}, ${scaleY.toFixed(3)})`,
          opacity: 0,
        },
      ],
      { duration: 420, easing: SPRING, fill: 'forwards' },
    );
    run.addEventListener('finish', () => {
      ghost.remove();
      target.style.opacity = '';
    });

    // And the title it replaced steps back into the trail, so the route is seen to grow.
    const crumbs = stageRef.current?.parentElement?.querySelectorAll('.dig-crumb');
    const landing = crumbs === undefined ? null : crumbs[crumbs.length - 2];
    if (!plan.oldTitle || !landing) return;
    const seat = landing.getBoundingClientRect();
    const back = document.createElement('div');
    back.className = 'dig-flyer bare';
    back.textContent = plan.oldText;
    Object.assign(back.style, {
      left: `${plan.oldTitle.left}px`,
      top: `${plan.oldTitle.top}px`,
      width: `${plan.oldTitle.width}px`,
      height: `${plan.oldTitle.height}px`,
    });
    document.body.appendChild(back);
    back
      .animate(
        [
          { transform: 'none', opacity: 0.9 },
          {
            transform: `translate(${seat.left - plan.oldTitle.left}px, ${seat.top - plan.oldTitle.top}px) scale(${(seat.width / plan.oldTitle.width).toFixed(3)}, ${(seat.height / plan.oldTitle.height).toFixed(3)})`,
            opacity: 0,
          },
        ],
        { duration: 380, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' },
      )
      .addEventListener('finish', () => back.remove());
  });

  // On a phone the list sits under the table, so a tap on a row would start a dig far above the
  // finger: bring the new middle into view, once, after it is drawn.
  useEffect(() => {
    if (!scrollToCentre.current) return;
    scrollToCentre.current = false;
    centreRef.current?.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
  }, [currentId]);

  // Backspace walks back up the trail, wherever the focus is as long as it is not in a text field.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
      if (e.key === 'Backspace' && trail.length > 1) {
        e.preventDefault();
        goBackTo(trail.length - 2);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [trail]);

  const onKindKey = (e: KeyboardEvent, pile: Pile): void => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      flip(pile, e.key === 'ArrowDown' ? 1 : -1);
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      const size = pile.shown.length;
      if (size === 0) return;
      e.preventDefault();
      const front = pile.shown[(((offsets[pile.kind.id] ?? 0) % size) + size) % size];
      const node = (e.currentTarget as HTMLElement).querySelector<HTMLElement>(`[data-card="${CSS.escape(front?.track.id ?? '')}"]`);
      if (front) dig(front.track, node, pile.kind.id);
    }
  };

  // The trail is one line: the last few steps as chips, the older ones behind a "+N" chip.
  const { hidden: hiddenSteps } = trailView(trail.length, phone ? TRAIL_VISIBLE_PHONE : TRAIL_VISIBLE);

  // The list of older steps closes on a click elsewhere and on Escape.
  useEffect(() => {
    if (!moreOpen) return;
    const close = (e: Event): void => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !(e.target as HTMLElement).closest('.dig-more-wrap')) setMoreOpen(false);
    };
    document.addEventListener('click', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('click', close);
      document.removeEventListener('keydown', close);
    };
  }, [moreOpen]);

  const activeIndex = settings.kinds.indexOf(activeKind);
  const stepKind = (step: number): void => {
    const list = settings.kinds;
    if (list.length === 0) return;
    setActiveKind(list[(activeIndex + step + list.length) % list.length] as JumpKindId);
  };

  return (
    <Split
      name="dig"
      picker={
        <TrackPicker
          library={library}
          notation={notation}
          mode="dig"
          filter={props.filter}
          onFilter={props.onFilter}
          currentId={currentId}
          fit={fit}
          uncovered={uncovered}
          onPick={(t) => dig(t, null, null, true)}
        />
      }
    >
      <div class="dig-board">
        {hintsShown.length > 0 && (
          <div class="dig-hints">
            {hintsShown.map((n) => (
              <div class="dig-hint" key={n}>
                <span class="num dig-hint-n">{n + 1}</span>
                <p>{hints[n]}</p>
                <button type="button" class="link" aria-label={`Dismiss hint ${n + 1}`} onClick={() => dismissHint(n)}>
                  Hide
                </button>
              </div>
            ))}
          </div>
        )}

        <nav class="dig-trail" aria-label="Dig trail">
          <span class="dig-trail-label num">trail {trail.length > 0 ? trail.length : ''}</span>
          {hiddenSteps > 0 && (
            <span class="dig-more-wrap">
              <button
                type="button"
                class="dig-more"
                aria-haspopup="true"
                aria-expanded={moreOpen}
                title={`${hiddenSteps} older ${plural(hiddenSteps, 'step')}`}
                onClick={() => setMoreOpen((v) => !v)}
              >
                +{hiddenSteps}
              </button>
              {moreOpen && (
                <ul class="dig-more-list" aria-label="Older steps">
                  {trail.slice(0, hiddenSteps).map((id, i) => {
                    const t = byId.get(id);
                    return (
                      <li key={`${id}-${i}`}>
                        <button type="button" class="dig-more-item" onClick={() => goBackTo(i)}>
                          <span class="num dig-more-n">{i + 1}</span>
                          {t?.key && <KeyGlyph keyCode={t.key} />}
                          <span class="ellipsis">{t ? t.title : id}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </span>
          )}
          {trail.length === 0 ? (
            <span class="muted">your dig route grows here</span>
          ) : (
            <span class="dig-crumbs">
              {trail.slice(hiddenSteps).map((id, n) => {
                const i = hiddenSteps + n;
                const t = byId.get(id);
                const kind = i > 0 ? kindBetween(byId.get(trail[i - 1] as string)?.key, t?.key) : null;
                return (
                  <button
                    key={`${id}-${i}`}
                    type="button"
                    class={i === trail.length - 1 ? 'dig-crumb here' : 'dig-crumb'}
                    data-kind={kind?.id}
                    title={t ? t.title : id}
                    aria-current={i === trail.length - 1 ? 'step' : undefined}
                    onClick={() => goBackTo(i)}
                  >
                    {t?.key && <KeyGlyph keyCode={t.key} />}
                    <span class="ellipsis">{t ? `${t.key ? `${formatKey(t.key, notation)} ` : ''}${t.title}` : id}</span>
                  </button>
                );
              })}
            </span>
          )}
          {trail.length > 1 && (
            <button type="button" class="pill dig-back" onClick={() => goBackTo(trail.length - 2)}>
              Back{!touch && <span class="kbd">Bksp</span>}
            </button>
          )}
          <button type="button" class="pill dig-help" onClick={() => setHintsShown(() => ALL_HINTS)}>
            ?<span class="visually-hidden"> Show the three hints</span>
          </button>
        </nav>

        <div class="dig-bar">
          <div class="dig-kinds" role="group" aria-label="Kinds of jump">
            {JUMP_KINDS.filter((k) => !phone || settings.kinds.includes(k.id)).map((k) => {
              const on = settings.kinds.includes(k.id);
              const pressed = phone ? activeKind === k.id : on;
              const count = allPiles.find((p) => p.kind.id === k.id)?.all.length;
              return (
                <button
                  key={k.id}
                  type="button"
                  // On a phone the row picks which pile is on screen, so a pill that is not the
                  // active one is simply not chosen: only the desktop row strikes a kind out.
                  class={`pill kind ${pressed ? 'on' : phone ? '' : 'off'}`}
                  data-kind={k.id}
                  aria-pressed={pressed}
                  title={current?.key ? k.why(current.key) : k.name}
                  onClick={() => {
                    if (phone) {
                      setActiveKind(k.id);
                      return;
                    }
                    const next = on ? settings.kinds.filter((id) => id !== k.id) : ALL_KIND_IDS.filter((id) => id === k.id || settings.kinds.includes(id));
                    if (next.length === 0) return;
                    update({ ...settings, kinds: [...next] });
                  }}
                >
                  <span class="kind-mark num" aria-hidden="true" data-len={k.tag.length}>
                    {k.tag}
                  </span>
                  {k.name}
                  {count !== undefined && <span class="num kind-count">{count}</span>}
                </button>
              );
            })}
          </div>
          {phone && (
            <button type="button" class="pill" aria-expanded={settingsOpen} onClick={() => setSettingsOpen((v) => !v)}>
              Settings
            </button>
          )}
          {(!phone || settingsOpen) && (
            <div class="dig-settings">
              {phone && (
                <div class="dig-kinds" role="group" aria-label="Show kinds">
                  {JUMP_KINDS.map((k) => {
                    const on = settings.kinds.includes(k.id);
                    return (
                      <button
                        key={k.id}
                        type="button"
                        class={`pill kind ${on ? 'on' : 'off'}`}
                        data-kind={k.id}
                        aria-pressed={on}
                        onClick={() => {
                          const next = on
                            ? settings.kinds.filter((id) => id !== k.id)
                            : ALL_KIND_IDS.filter((id) => id === k.id || settings.kinds.includes(id));
                          if (next.length === 0) return;
                          update({ ...settings, kinds: [...next] });
                        }}
                      >
                        {k.name}
                      </button>
                    );
                  })}
                </div>
              )}
              <label class="dig-slider">
                per pile
                <input
                  type="range"
                  min={2}
                  max={ALL_PER_PILE}
                  step={1}
                  aria-label="Maximum per pile"
                  value={settings.maxPerPile}
                  onInput={(e) => update({ ...settings, maxPerPile: Number(e.currentTarget.value) })}
                />
                <b class="num">{settings.maxPerPile >= ALL_PER_PILE ? 'all' : settings.maxPerPile}</b>
              </label>
              <button
                type="button"
                class={settings.noKeyLock ? 'pill on' : 'pill'}
                aria-pressed={settings.noKeyLock}
                title="The pitch fader moves the key too"
                onClick={() => update({ ...settings, noKeyLock: !settings.noKeyLock })}
              >
                No key lock
              </button>
              {settings.noKeyLock && (
                <label class="dig-slider">
                  pitch
                  <PitchField
                    value={session.pitch}
                    range={props.pitchRange}
                    onChange={(next) => onSession((s) => ({ ...s, pitch: next }))}
                  />
                  %
                </label>
              )}
              <button
                type="button"
                class="pill"
                onClick={() => {
                  update({ ...DEFAULT_DIG_SETTINGS, kinds: [...ALL_KIND_IDS] });
                  setTempoFilter('all');
                  onSession((s) => ({ ...s, pitch: 0 }));
                }}
              >
                Reset
              </button>
            </div>
          )}
        </div>

        <div class="dig-counters" role="group" aria-label="Counters">
          {(['all', 'in', 'off'] as const).map((id) => (
            <button
              key={id}
              type="button"
              class={tempoFilter === id ? 'dig-counter on' : 'dig-counter'}
              aria-pressed={tempoFilter === id}
              onClick={() => setTempoFilter(tempoFilter === id ? 'all' : id)}
            >
              <b class="num">{totals[id].toLocaleString('en')}</b>{' '}
              {id === 'all' ? 'matches' : id === 'in' ? inTempoLabel(props.pitchRange) : 'off tempo'}
            </button>
          ))}
          <span class="muted dig-counter-note">a counter is also a quick filter</span>
          <span class="muted dig-uncovered">
            <b class="num">{uncovered.size}</b> uncovered
          </span>
        </div>

        <div class="dig-stage" ref={stageRef} data-phone={phone ? 'yes' : 'no'} style={{ '--fan-up-reach': `${FAN_UP_REACH}px`, '--fan-down-reach': `${FAN_DOWN_REACH}px` }}>
          <svg class="dig-lines" aria-hidden="true">
            <path ref={lineRef} class="dig-line" />
          </svg>

          <div class="dig-centre" ref={centreRef}>
            {current === null ? (
              <p class="dig-centre-empty">
                <b>Pick any track in the list.</b> It lands here, and five piles grow around it, one per jump on the wheel.
              </p>
            ) : (
              <>
                <p class="dig-eyebrow num">digging from</p>
                <div class={current.key ? 'dig-centre-key' : 'dig-centre-key none'}>
                  {current.key && <KeyGlyph keyCode={current.key} />}
                  <span class="num">{current.key ? formatKey(current.key, notation) : 'no key'}</span>
                </div>
                <p class="dig-centre-sub num">{current.key ? formatKey(current.key, 'musical') : 'nothing to match on'}</p>
                <h2 class="dig-centre-title">{current.title}</h2>
                <p class="dig-centre-artist">{current.artist}</p>
                <p class="dig-centre-bpm num">
                  <b>{current.bpm ?? '-'}</b> BPM{current.genre === undefined ? '' : ` ${current.genre}`}
                </p>
                {centreNote(current) !== '' && <p class="dig-centre-note">{centreNote(current)}</p>}
                {pitched && current.key && <p class="dig-centre-pitch">{pitchLine(current.key, pitch, notation)}</p>}
                <button type="button" class="link dig-edit-open" aria-haspopup="dialog" onClick={() => editRef.current?.showModal()}>
                  {current.key ? 'Edit key and BPM' : 'Enter a key'}
                </button>
                <dialog class="dig-edit" ref={editRef} aria-labelledby="dig-edit-title">
                  <h3 id="dig-edit-title">{current.title}</h3>
                  <p class="muted">Correct what the import got wrong, or fill in what it left out. Each field saves on its own.</p>
                  <ManualEntry key={current.id} track={current} notation={notation} records={recordNames(library)} onSave={saveEdit} />
                  <button type="button" class="pill" onClick={() => editRef.current?.close()}>
                    Done
                  </button>
                </dialog>
              </>
            )}
          </div>

          {piles.map((pile) => (
            <PileView
              key={pile.kind.id}
              pile={pile}
              notation={notation}
              phone={phone}
              hasCurrent={current !== null}
              hasKey={current?.key !== undefined}
              offset={offsets[pile.kind.id] ?? 0}
              fanned={fanned === pile.kind.id}
              uncovered={uncovered}
              justFound={justFound}
              onFan={(open) => setFanned(open ? pile.kind.id : null)}
              onFlip={(direction) => flip(pile, direction)}
              onPick={(card, node) => dig(card.track, node, pile.kind.id)}
              onUncover={uncover}
              onKeyDown={(e) => onKindKey(e, pile)}
              onSwipe={stepKind}
              pitchRange={props.pitchRange}
              noKeyLock={settings.noKeyLock}
              low={low}
            />
          ))}

          {phone && settings.kinds.length > 1 && (
            <div class="dig-dots" aria-hidden="true">
              {settings.kinds.map((id) => (
                <i key={id} class={id === activeKind ? 'on' : ''} />
              ))}
            </div>
          )}
        </div>
      </div>
    </Split>
  );
}

/**
 * The pitch without key lock, typed in. The field keeps its own text while the DJ types, so a
 * half-typed "-" or "4," never turns into 0 and jumps back; a finished number is applied at once,
 * the rest when the field is left or Enter is pressed. The arrow keys step by 0.1, with Shift by 1.
 */
function PitchField(props: { value: number; range: number; onChange: (pitch: number) => void }): JSX.Element {
  const [draft, setDraft] = useState<string | null>(null);
  const apply = (n: number): void => props.onChange(clampPitch(n, props.range));
  // When the pitch that counts is no longer the number in the field (a narrower fader clamped it, a
  // Reset zeroed it, or a typed number ran past the fader), the field shows the pitch that counts.
  // A half-typed "-" or "4," reads as nothing yet, or as the pitch already applied, and stays.
  useEffect(() => {
    if (draft === null) return;
    const typed = readPitchOnLeave(draft);
    if (typed !== null && typed !== props.value) setDraft(null);
  }, [props.value, props.range]);
  const settle = (text: string): void => {
    const n = readPitchOnLeave(text);
    if (n !== null) apply(n);
    setDraft(null);
  };
  return (
    <input
      type="text"
      inputMode="decimal"
      role="spinbutton"
      class="num-input dig-pitch"
      aria-label="Pitch change, without key lock"
      aria-valuemin={-props.range}
      aria-valuemax={props.range}
      aria-valuenow={props.value}
      autoComplete="off"
      spellcheck={false}
      value={draft ?? showPitch(props.value)}
      onInput={(e) => {
        const text = e.currentTarget.value;
        setDraft(text);
        const n = readPitchWhileTyping(text);
        if (n !== null) apply(n);
      }}
      onBlur={(e) => settle(e.currentTarget.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          settle(e.currentTarget.value);
          return;
        }
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        const step = (e.shiftKey ? 1 : 0.1) * (e.key === 'ArrowUp' ? 1 : -1);
        const base = readPitchOnLeave(e.currentTarget.value) ?? props.value;
        setDraft(null);
        apply(base + step);
      }}
    />
  );
}

/** The in-tempo counter names the rule it counts by: the pitch range picked in the header. */
function inTempoLabel(range: PitchRange): string {
  return range === 100 ? 'in tempo' : `in tempo at ${pitchRangeLabel(range)}`;
}

/** The record a track sits on and whether the DJ typed it in: the facts under the middle's BPM. */
function centreNote(track: Track): string {
  const parts = [vinylSummary(track)];
  if (track.flags.includes('manual-entry')) parts.push('entered by you');
  return parts.filter((p) => p !== '').join(', ');
}

/** Where the middle lands at this pitch without key lock; two keys when it sits between them. */
function pitchLine(key: NonNullable<Track['key']>, pitch: number, notation: KeyNotation): string {
  const result = keyAtPitch(key, pitch);
  if (Math.abs(result.centsOff) > BETWEEN_KEYS_CENTS) {
    const lower = formatKey(transpose(key, Math.floor(result.semitones)), notation);
    const upper = formatKey(transpose(key, Math.ceil(result.semitones)), notation);
    return `At ${formatPitch(pitch)} this sits between ${lower} and ${upper}: treat the piles as rough.`;
  }
  return `At ${formatPitch(pitch)} this lands in ${formatKey(result.key, notation)}.`;
}

function PileView(props: {
  pile: Pile;
  notation: KeyNotation;
  phone: boolean;
  hasCurrent: boolean;
  hasKey: boolean;
  offset: number;
  fanned: boolean;
  uncovered: ReadonlySet<string>;
  justFound: string | null;
  onFan: (open: boolean) => void;
  onFlip: (direction: number) => void;
  onPick: (card: DigCard, node: HTMLElement | null) => void;
  onUncover: (id: string) => void;
  onKeyDown: (e: KeyboardEvent) => void;
  onSwipe: (step: number) => void;
  pitchRange: PitchRange;
  noKeyLock: boolean;
  low: boolean;
}): JSX.Element {
  const { pile, offset } = props;
  const place = PLACES[pile.kind.id];
  const direction = pileDirection(pile.kind.id, props.phone, props.low);
  const open = props.fanned;
  const size = pile.shown.length;
  const drag = useRef({ active: false, moved: false, x: 0, y: 0, taken: 0 });
  /** Adds up the wheel's deltas: a trackpad's dozens of small events are one notch, not dozens of flips. */
  const wheel = useRef(createWheelAccumulator());
  /**
   * The kind of pointer that last pressed on this pile. A finger has no hover: a tap sends a
   * compatibility mouseover before its click, and opening the fan on that moved another card under
   * the finger before the click landed. So only a mouse fans on hover, and for a finger the header
   * is the one switch.
   */
  const pointer = useRef<string>('mouse');

  const fanLimit = visibleFanned(direction);
  const visible = Math.min(size, open ? fanLimit : VISIBLE_STACKED);
  const deeper = size - visible + pile.hidden;

  const style: Record<string, string | number> = props.phone
    ? { '--kind-colour': `var(--kind-${pile.kind.id})` }
    : {
        gridRow: place.row,
        gridColumn: place.column,
        justifySelf: place.justify,
        alignSelf: place.row === 1 ? 'end' : place.row === 3 ? 'start' : 'center',
        '--kind-colour': `var(--kind-${pile.kind.id})`,
      };

  const header = (
    <div class="dig-pile-head">
      <span class="dig-pile-name">{pile.kind.name}</span>
      <span class="num dig-pile-key">{pile.key ? formatKey(pile.key, props.notation) : ''}</span>
      <span class="num dig-pile-count">
        {props.hasKey ? (
          <>
            <b>{pile.inTempo.length}</b> in tempo of {pile.all.length}
          </>
        ) : (
          'waiting for a track'
        )}
      </span>
      <p class="dig-pile-why">
        {pile.key ? pile.kind.why(pile.key) : ''}
        {/* A pile that opens upward has no room above its fan for this note, so it sits here. */}
        {direction === -1 && deeper > 0 && <span class="num dig-pile-deeper">+{deeper} deeper, keep flipping</span>}
      </p>
    </div>
  );

  const body = (
    <div class="dig-pile-cards">
      {size === 0 && (
        <p class="dig-pile-empty">
          {!props.hasCurrent
            ? pile.kind.name
            : !props.hasKey
              ? 'this track has no key'
              : pile.all.length === 0
                ? `nothing in ${pile.key ? formatKey(pile.key, props.notation) : 'this key'}`
                : 'nothing left after the filter'}
        </p>
      )}
      {pile.shown.map((card, i) => {
        const depth = ((i - offset) % size + size) % size;
        const classes = ['dig-card'];
        if (depth === 0) classes.push('front');
        if (depth >= (open ? fanLimit : VISIBLE_STACKED)) classes.push('deep');
        if (!isInTempo(card.tempo)) classes.push('off-tempo');
        if (!props.uncovered.has(card.track.id)) classes.push('unseen');
        if (props.justFound === card.track.id) classes.push('found');
        const shift = props.noKeyLock ? keyShiftText(card.track.key, card.tempo, props.notation) : null;
        // In an open fan a card can be pointed at only on the strip of it that shows: the card that
        // lifts under the pointer covers the strips next to it, and if its whole face still caught
        // the pointer, a sweep in that direction would skip the next card. The face is drawn full
        // size; only the button around it, which takes the pointer, is cut to the strip.
        const strip = !open ? null : direction === 1 ? (depth < visible - 1 ? FAN_STEP : null) : depth > 0 ? FAN_STEP_UP : null;
        return (
          <button
            key={card.track.id}
            type="button"
            data-card={card.track.id}
            class={classes.join(' ')}
            // The stacking order goes through a custom property, not an inline z-index, so the
            // stylesheet can still lift the card under the pointer above its neighbours.
            style={{
              transform: cardTransform(depth, open, direction),
              '--z': open && direction === 1 ? depth + 1 : size - depth,
              ...(strip === null ? {} : { height: `${strip}px` }),
            }}
            tabIndex={-1}
            onPointerEnter={() => {
              if (open) props.onUncover(card.track.id);
            }}
            onClick={(e) => {
              if (drag.current.moved) return;
              props.onPick(card, e.currentTarget as HTMLElement);
            }}
          >
            <span class="dig-card-in">
              <span class="ellipsis dig-card-title">{card.track.title}</span>
              <span class="dig-card-sub">
                <span class="ellipsis muted dig-card-artist">{card.track.artist}</span>
                {shift !== null && (
                  <span class="num dig-card-shift" title={`Without key lock, ${tempoText(card.tempo, props.pitchRange)} moves the key: ${shift}`}>
                    {shift}
                  </span>
                )}
              </span>
              <span class="dig-card-foot num">
                <span>{card.track.bpm ?? '-'} BPM</span>
                <span class={isInTempo(card.tempo) ? 'dig-card-tempo' : 'dig-card-tempo off'}>{tempoText(card.tempo, props.pitchRange)}</span>
              </span>
            </span>
          </button>
        );
      })}
      {deeper > 0 && direction === 1 && <span class="dig-deeper num">+{deeper} deeper, keep flipping</span>}
    </div>
  );

  return (
    <div
      class={`dig-pile${open ? ' fanned' : ''}${direction === -1 ? ' upward' : ''}`}
      data-pile={pile.kind.id}
      style={style}
      tabIndex={0}
      role="group"
      aria-label={`${pile.kind.name}${pile.key ? `, ${formatKey(pile.key, props.notation)}` : ''}, ${size} ${plural(size, 'card')}`}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') props.onFan(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') props.onFan(false);
      }}
      onFocus={(e) => {
        // Keyboard focus fans the pile open; the focus a tap gives it does not (see `pointer`).
        if ((e.currentTarget as HTMLElement).matches(':focus-visible')) props.onFan(true);
      }}
      onBlur={(e) => {
        if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) props.onFan(false);
      }}
      onKeyDown={props.onKeyDown}
      onWheel={(e) => {
        if (size < 2) return;
        e.preventDefault();
        const step = wheel.current.push(e.deltaY, e.deltaMode, performance.now());
        if (step !== 0) props.onFlip(step);
      }}
      onPointerDown={(e) => {
        pointer.current = e.pointerType;
        drag.current = { active: true, moved: false, x: e.clientX, y: e.clientY, taken: 0 };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d.active) return;
        const dy = e.clientY - d.y;
        const dx = e.clientX - d.x;
        if (props.phone && !d.moved && Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) {
          d.moved = true;
          d.active = false;
          props.onSwipe(dx < 0 ? 1 : -1);
          return;
        }
        if (Math.abs(dy) > 6) d.moved = true;
        while (dy - d.taken >= 34) {
          d.taken += 34;
          props.onFlip(1);
        }
        while (dy - d.taken <= -34) {
          d.taken -= 34;
          props.onFlip(-1);
        }
      }}
      onPointerUp={() => {
        drag.current.active = false;
        setTimeout(() => {
          drag.current.moved = false;
        }, 0);
      }}
      onClick={(e) => {
        if ((props.phone || pointer.current !== 'mouse') && (e.target as HTMLElement).closest('.dig-pile-head')) props.onFan(!props.fanned);
      }}
    >
      {direction === 1 ? (
        <>
          {header}
          {body}
        </>
      ) : (
        <>
          {body}
          {header}
        </>
      )}
    </div>
  );
}
