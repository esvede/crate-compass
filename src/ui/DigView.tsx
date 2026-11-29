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
  pileCards,
} from '../core/dig';
import type { DigCard, JumpKind, JumpKindId, Pile, TempoFilter } from '../core/dig';
import type { Library, Track } from '../core/types';
import { keyShiftText, tempoText } from './digText';
import { plural } from './format';
import { clampPitch, readPitchOnLeave, readPitchWhileTyping, showPitch } from './pitchInput';
import { DEFAULT_DIG_SETTINGS, loadDigSettings, loadTipsHidden, saveDigSettings, saveTipsHidden } from './digSettings';
import type { DigSettings } from './digSettings';
import { KeyGlyph } from './Key';
import type { PickerFilter } from './pickerList';
import { PilePanel } from './PilePanel';
import { Split } from './Split';
import { ManualEntry, recordNames, vinylSummary } from './TrackEdit';
import { TrackPicker } from './TrackPicker';
import { stepTrail, trailView } from './trail';
import { PHONE_QUERY, REDUCED_MOTION_QUERY, TOUCH_QUERY, useMediaQuery } from './useMediaQuery';
import { createWheelAccumulator } from './wheelFlip';

/**
 * The Dig screen: one track in the middle, and everything that fits after it in five piles, one per
 * kind of jump, each on the spot of that jump around the wheel. Flipping a pile is digging through
 * a crate; clicking a card makes it the new middle and the old one steps back into the trail.
 *
 *     down     same      up        row 1: down, same, up
 *               centre             row 2: the centre, in the middle column
 *     relative           boost     row 3: relative, boost
 *
 * Clockwise from the top that is same, up, boost, relative, down: the order of the jumps around the
 * wheel.
 *
 * A pile has one size and nothing in it moves under the pointer: the wheel, a drag or the arrow keys
 * flip the front card in place, and a click on the pile's header opens the whole pile as a list in a
 * panel next to the table. The two used to fight (a hover fanned the pile open, the wheel flipped
 * it, the cards moved under the pointer and the fan laid itself out again).
 */

interface Place {
  row: number;
  column: number;
  justify: 'start' | 'center' | 'end';
}

const PLACES: Record<JumpKindId, Place> = {
  down: { row: 1, column: 1, justify: 'end' },
  same: { row: 1, column: 2, justify: 'center' },
  up: { row: 1, column: 3, justify: 'start' },
  relative: { row: 3, column: 1, justify: 'end' },
  boost: { row: 3, column: 3, justify: 'start' },
};

/** Cards drawn in a pile at rest. Deeper ones are there but not drawn. */
const VISIBLE_STACKED = 5;
const FLIP_MS = 450;
/** How many steps of the trail show as chips; the older ones fold into one "+N" chip. */
const TRAIL_VISIBLE = 5;
const TRAIL_VISIBLE_PHONE = 3;
const SPRING = 'cubic-bezier(.2,.8,.2,1)';

function cardTransform(depth: number): string {
  const d = Math.min(depth, VISIBLE_STACKED);
  const tilt = d === 0 ? 0 : ((d * 37) % 5) - 2;
  return `translate(${(d * 1.5).toFixed(1)}px, ${(d * 4).toFixed(1)}px) rotate(${tilt}deg) scale(${(1 - d * 0.014).toFixed(3)})`;
}

/** The three hints, worded for a pointer and keyboard, and for a finger: a phone has no hover and no arrow keys. */
const HINTS = {
  pointer: [
    'Click any track in the list. It lands in the middle, and five piles grow around it, one per jump on the wheel.',
    'Scroll, drag or use the arrow keys on a pile to flip through it like records in a bin. Click its header to see the whole pile as a list.',
    'Click a card to make it the new middle. The trail at the top takes you back, and so does Backspace.',
  ],
  touch: [
    'Tap any track in the list. It lands in the middle, and the tracks that fit fall into piles, one per jump on the wheel.',
    'Drag a pile up or down to flip through it like records in a bin. Tap its header to see the whole pile as a list.',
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
  return { trail: [], hints: loadTipsHidden() ? [] : [0], uncovered: new Set<string>(), pitch: 0 };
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
  const reduced = useMediaQuery(REDUCED_MOTION_QUERY);
  const touch = useMediaQuery(TOUCH_QUERY);
  const hints = touch ? HINTS.touch : HINTS.pointer;

  const [settings, setSettings] = useState<DigSettings>(loadDigSettings);
  const [tempoFilter, setTempoFilter] = useState<TempoFilter>('all');
  const [offsets, setOffsets] = useState<Record<string, number>>({});
  /** The pile whose whole list is open in the panel next to the table. One at a time. */
  const [openPile, setOpenPile] = useState<JumpKindId | null>(null);
  /** The header that opened the panel, so Esc and the close button hand the focus back to it. */
  const opener = useRef<HTMLElement | null>(null);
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
    setOpenPile(null);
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
    setOpenPile(null);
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
    dismissHint(1);
    if (!movingCard || reduced) return;
    const node = stageRef.current?.querySelector<HTMLElement>(
      `[data-pile="${pile.kind.id}"] [data-card="${CSS.escape(movingCard.track.id)}"]`,
    );
    if (!node) return;
    // The front card lifts and goes to the back, all inside the pile's own box: the pile keeps its size.
    node.animate(
      [
        { transform: cardTransform(movingDepth), offset: 0 },
        { transform: `translate(${direction > 0 ? 14 : -14}px, -18px) rotate(${direction > 0 ? 4 : -4}deg) scale(1.03)`, offset: 0.45 },
        { transform: cardTransform(direction > 0 ? size - 1 : 0), offset: 1 },
      ],
      { duration: FLIP_MS, easing: SPRING },
    );
  };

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
    // On the header button Enter and Space belong to the button: they open the list.
    if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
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

  const closePanel = (): void => {
    setOpenPile(null);
    const back = opener.current;
    opener.current = null;
    if (back?.isConnected) back.focus({ preventScroll: true });
  };

  // The open pile closes on Escape and on a click anywhere outside the panel and the pile headers (a
  // header of its own toggles the panel, so it must not close it first). A click, not a press: the
  // table gives back the room of the panel, and that must not happen between the press and the click,
  // or the click would land on whatever moved under the pointer. The listeners are set in a layout
  // effect so they are there from the first frame the panel is.
  useLayoutEffect(() => {
    if (openPile === null) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') closePanel();
    };
    const onClick = (e: MouseEvent): void => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('.dig-panel, .dig-pile-head')) return;
      setOpenPile(null);
      opener.current = null;
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('click', onClick);
    };
  }, [openPile]);

  // A pile that left the table (a kind switched off, another pile on a phone) leaves its panel with it.
  useEffect(() => {
    if (openPile !== null && !piles.some((p) => p.kind.id === openPile)) setOpenPile(null);
  }, [piles, openPile]);

  const togglePile = (kind: JumpKindId, head: HTMLElement): void => {
    if (openPile === kind) {
      closePanel();
      return;
    }
    opener.current = head;
    setOpenPile(kind);
    dismissHint(1);
  };

  const openList = openPile === null ? null : (piles.find((p) => p.kind.id === openPile) ?? null);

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

        <div class="dig-body">
        <div class="dig-stage" ref={stageRef} data-phone={phone ? 'yes' : 'no'}>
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
              open={openPile === pile.kind.id}
              uncovered={uncovered}
              justFound={justFound}
              onOpen={(head) => togglePile(pile.kind.id, head)}
              onFlip={(direction) => flip(pile, direction)}
              onPick={(card, node) => dig(card.track, node, pile.kind.id)}
              onKeyDown={(e) => onKindKey(e, pile)}
              onSwipe={stepKind}
              pitchRange={props.pitchRange}
              noKeyLock={settings.noKeyLock}
              tempoFilter={tempoFilter}
            />
          ))}

          {hintsShown.length > 0 && (
            <div class="dig-tip" role="status" aria-label="Tip" key={hintsShown[0]}>
              <span class="num dig-tip-n">
                {(hintsShown[0] as number) + 1} / {hints.length}
              </span>
              <p>{hints[hintsShown[0] as number]}</p>
              <span class="dig-tip-actions">
                {hintsShown.length > 1 && (
                  <button type="button" class="link" onClick={() => dismissHint(hintsShown[0] as number)}>
                    Next
                  </button>
                )}
                <button
                  type="button"
                  class="link"
                  aria-label="Hide the tips"
                  onClick={() => {
                    setHintsShown(() => []);
                    saveTipsHidden(true);
                  }}
                >
                  Hide
                </button>
              </span>
            </div>
          )}

          {phone && settings.kinds.length > 1 && (
            <div class="dig-dots" aria-hidden="true">
              {settings.kinds.map((id) => (
                <i key={id} class={id === activeKind ? 'on' : ''} />
              ))}
            </div>
          )}
        </div>

        {openList && (
          <PilePanel
            pile={openList}
            list={pileCards(openList, tempoFilter)}
            notation={notation}
            pitchRange={props.pitchRange}
            uncovered={uncovered}
            phone={phone}
            onPick={(card, row) => dig(card.track, row, openList.kind.id)}
            onClose={closePanel}
          />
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
  open: boolean;
  uncovered: ReadonlySet<string>;
  justFound: string | null;
  onOpen: (head: HTMLElement) => void;
  onFlip: (direction: number) => void;
  onPick: (card: DigCard, node: HTMLElement | null) => void;
  onKeyDown: (e: KeyboardEvent) => void;
  onSwipe: (step: number) => void;
  pitchRange: PitchRange;
  noKeyLock: boolean;
  tempoFilter: TempoFilter;
}): JSX.Element {
  const { pile, offset } = props;
  const place = PLACES[pile.kind.id];
  const size = pile.shown.length;
  const drag = useRef({ active: false, moved: false, x: 0, y: 0, taken: 0 });
  /** Adds up the wheel's deltas: a trackpad's dozens of small events are one notch, not dozens of flips. */
  const wheel = useRef(createWheelAccumulator());

  const style: Record<string, string | number> = props.phone
    ? { '--kind-colour': `var(--kind-${pile.kind.id})` }
    : {
        gridRow: place.row,
        gridColumn: place.column,
        justifySelf: place.justify,
        alignSelf: place.row === 1 ? 'end' : place.row === 3 ? 'start' : 'center',
        '--kind-colour': `var(--kind-${pile.kind.id})`,
      };

  const front = size === 0 ? 0 : ((offset % size) + size) % size;
  const total = pileCards(pile, props.tempoFilter).length;
  const sentence = pile.key ? pile.kind.why(pile.key) : '';

  return (
    <div
      class={`dig-pile${props.open ? ' open' : ''}`}
      data-pile={pile.kind.id}
      style={style}
      tabIndex={0}
      role="group"
      aria-label={`${pile.kind.name}${pile.key ? `, ${formatKey(pile.key, props.notation)}` : ''}, ${size} ${plural(size, 'card')}`}
      onKeyDown={props.onKeyDown}
      onWheel={(e) => {
        if (size < 2) return;
        e.preventDefault();
        const step = wheel.current.push(e.deltaY, e.deltaMode, performance.now());
        if (step !== 0) props.onFlip(step);
      }}
      onPointerDown={(e) => {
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
    >
      <div class="dig-pile-top">
        <button
          type="button"
          class="dig-pile-head"
          aria-expanded={props.open}
          aria-haspopup="dialog"
          aria-label={`${pile.kind.name}: show all ${total} in a list`}
          title={sentence === '' ? 'Show the whole pile as a list' : `${sentence} Click to see the whole pile as a list.`}
          disabled={total === 0}
          onClick={(e) => props.onOpen(e.currentTarget as HTMLElement)}
        >
          <span class="dig-pile-title">
            <span class="dig-pile-name">{pile.kind.name}</span>
            <span class="num dig-pile-key">{pile.key ? formatKey(pile.key, props.notation) : ''}</span>
          </span>
          <span aria-hidden="true" />
          <span class="num dig-pile-count">
            {props.hasKey ? (
              <>
                <b>{pile.inTempo.length}</b> in tempo of {pile.all.length}
              </>
            ) : (
              'waiting for a track'
            )}
          </span>
          <span class="num dig-pile-all" aria-hidden="true">
            {total > 0 ? `all ${total}` : ''}
          </span>
        </button>
        {size > 0 && (
          <span class="num dig-pile-pos" aria-live="polite" title={`Card ${front + 1} of the ${size} on the table`}>
            {front + 1} / {size}
          </span>
        )}
      </div>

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
          if (depth >= VISIBLE_STACKED) classes.push('deep');
          if (!isInTempo(card.tempo)) classes.push('off-tempo');
          if (!props.uncovered.has(card.track.id)) classes.push('unseen');
          if (props.justFound === card.track.id) classes.push('found');
          const shift = props.noKeyLock ? keyShiftText(card.track.key, card.tempo, props.notation) : null;
          return (
            <button
              key={card.track.id}
              type="button"
              data-card={card.track.id}
              class={classes.join(' ')}
              // The stacking order goes through a custom property, not an inline z-index.
              style={{ transform: cardTransform(depth), '--z': size - depth }}
              tabIndex={-1}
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
      </div>
    </div>
  );
}
