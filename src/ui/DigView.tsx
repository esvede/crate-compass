import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Dispatch, StateUpdater } from 'preact/hooks';
import type { JSX } from 'preact';
import { formatKey, transpose } from '../core/keys';
import type { KeyNotation } from '../core/keys';
import { BETWEEN_KEYS_CENTS, formatPitch, keyAtPitch, pitchRangeLabel } from '../core/pitch';
import type { PitchRange } from '../core/pitch';
import { applyManualEditToLibrary } from '../core/trackEdit';
import type { ManualEdit } from '../core/trackEdit';
import { ALL_KIND_IDS, ALL_PER_PILE, buildPiles, isInTempo, JUMP_KINDS, kindBetween } from '../core/dig';
import type { DigCard, JumpKind, JumpKindId, Pile, TempoFilter } from '../core/dig';
import type { KeyCode, Library, Track } from '../core/types';
import { keyShiftText, tempoText } from './digText';
import { plural } from './format';
import { clampPitch, readPitchOnLeave, readPitchWhileTyping, showPitch } from './pitchInput';
import { DEFAULT_DIG_SETTINGS, loadDigSettings, loadTipsHidden, saveDigSettings, saveTipsHidden } from './digSettings';
import type { DigSettings } from './digSettings';
import { KeyGlyph } from './Key';
import type { PickerFilter } from './pickerList';
import { Split } from './Split';
import { ManualEntry, recordNames, vinylSummary } from './TrackEdit';
import { TrackPicker } from './TrackPicker';
import { stepTrail, trailView } from './trail';
import { PHONE_QUERY, REDUCED_MOTION_QUERY, TOUCH_QUERY, useMediaQuery } from './useMediaQuery';

/**
 * The Dig screen: the selected track in a slim bar on top, and under it everything that fits after
 * it in five columns side by side, one per kind of jump, in the order of the wheel:
 *
 *     -1 down | same key | +1 up | +2 boost | relative
 *
 * Every card of every column is on screen at once; a column with more cards than fit scrolls on its
 * own. Clicking a card makes it the selected track and the old one steps back into the trail. Hovering
 * a card lifts it and lights it in the colour of its column; nothing moves under the pointer, so there
 * is nothing to fight with.
 */

/** How many steps of the trail show as chips; the older ones fold into one "+N" chip. */
const TRAIL_VISIBLE = 5;
const TRAIL_VISIBLE_PHONE = 3;
const SPRING = 'cubic-bezier(.2,.8,.2,1)';

/** The three hints, worded for a pointer and keyboard, and for a finger: a phone has no hover and no arrow keys. */
const HINTS = {
  pointer: [
    'Click any track in the list. It becomes the selected track, and everything that fits falls into five columns, one per jump on the wheel.',
    'Scroll a column to dig through it, or move between the cards with the arrow keys. Hover a column head to see what its jump does.',
    'Click a card to make it the selected track. The trail at the top takes you back, and so does Backspace.',
  ],
  touch: [
    'Tap any track in the list. It becomes the selected track, and the tracks that fit fall into columns, one per jump on the wheel.',
    'Swipe sideways or tap a pill to switch column, and scroll a column to dig through it.',
    'Tap a card to make it the selected track. The trail at the top takes you back.',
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
  const [activeKind, setActiveKind] = useState<JumpKindId>('same');
  const [justFound, setJustFound] = useState<string | null>(null);
  /** The card the arrow keys are on: the one card of the table that sits in the tab order. */
  const [focusId, setFocusId] = useState<string | null>(null);
  const ringTimer = useRef<number | null>(null);
  const { trail, uncovered, hints: hintsShown } = session;
  const setTrail = (next: (t: string[]) => string[]): void => onSession((s) => ({ ...s, trail: next(s.trail) }));
  const setUncovered = (next: (seen: ReadonlySet<string>) => ReadonlySet<string>): void =>
    onSession((s) => ({ ...s, uncovered: next(s.uncovered) }));
  const setHintsShown = (next: (shown: readonly number[]) => readonly number[]): void =>
    onSession((s) => ({ ...s, hints: next(s.hints) }));
  /** Set when a dig starts on a phone, so the new selected track is scrolled into view once it is drawn. */
  const scrollToNow = useRef(false);
  /** The column the focus goes back to after a dig by keyboard, since the card that had it is gone. */
  const refocus = useRef<JumpKindId | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** The list of the older steps behind the "+N" chip. */
  const [moreOpen, setMoreOpen] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const nowRef = useRef<HTMLDivElement>(null);
  /** The card that is on its way to the bar, so the arrival can be animated after the render. */
  const flight = useRef<{ from: DOMRect; title: string; kind: JumpKindId; oldTitle: DOMRect | null; oldText: string } | null>(null);
  const swipe = useRef({ active: false, moved: false, x: 0, y: 0 });

  const currentId = trail.length > 0 ? (trail[trail.length - 1] as string) : null;
  const byId = useMemo(() => new Map(library.tracks.map((t) => [t.id, t])), [library]);
  const current = currentId === null ? null : (byId.get(currentId) ?? null);
  const editRef = useRef<HTMLDialogElement>(null);

  // A track picked on another tab (the library list, the records view, the wheel) starts a new dig here.
  useEffect(() => {
    if (props.selectedId === null || props.selectedId === currentId) return;
    setTrail((t) => stepTrail(t, props.selectedId as string, true));
  }, [props.selectedId]);

  // Without key lock the fader moves the key and the tempo together: the columns are dug around the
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

  // The counters are about the whole hand, not about the column that happens to be on screen on a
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
  // Which column each track of the list falls in, so its row carries the colour and tag of that column.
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

  const dismissHint = (index: number): void => {
    if (!hintsShown.includes(index)) return;
    setHintsShown((shown) => shown.filter((n) => n !== index));
  };

  /**
   * Dig from a track. A card of a column extends the trail; a track from the list starts a new one.
   * The same track twice in a row is no step at all.
   */
  const dig = (track: Track, fromCard: HTMLElement | null, kind: JumpKindId | null, fresh = false, byKeyboard = false): void => {
    if (track.id === currentId) return;
    if (fromCard && kind && !reduced) {
      const title = nowRef.current?.querySelector('.dig-now-title');
      flight.current = {
        from: fromCard.getBoundingClientRect(),
        title: track.title,
        kind,
        oldTitle: title ? title.getBoundingClientRect() : null,
        oldText: title?.textContent ?? '',
      };
    }
    refocus.current = byKeyboard ? kind : null;
    setTrail((t) => stepTrail(t, track.id, fresh));
    setMoreOpen(false);
    uncover(track.id);
    props.onSelect(track.id);
    if (phone) scrollToNow.current = true;
    setHintsShown((shown) => (shown.includes(0) ? [1, 2] : shown.filter((n) => n !== 2)));
  };

  const goBackTo = (index: number): void => {
    if (index < 0 || index >= trail.length) return;
    setMoreOpen(false);
    setTrail((t) => t.slice(0, index + 1));
    const id = trail[index];
    if (id !== undefined) props.onSelect(id);
  };

  // The card that was clicked flies to the bar, and the title it replaces flies to the trail.
  useLayoutEffect(() => {
    const plan = flight.current;
    flight.current = null;
    if (!plan || reduced) return;
    const target = nowRef.current?.querySelector<HTMLElement>('.dig-now-title');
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
    const scaleY = Math.max(0.2, Math.min(4, to.height / plan.from.height));
    const run = ghost.animate(
      [
        { transform: 'none', opacity: 1 },
        {
          transform: `translate(${to.left - plan.from.left}px, ${to.top - plan.from.top}px) scale(${(to.width / plan.from.width).toFixed(3)}, ${scaleY.toFixed(3)})`,
          opacity: 0,
        },
      ],
      { duration: 360, easing: SPRING, fill: 'forwards' },
    );
    run.addEventListener('finish', () => {
      ghost.remove();
      target.style.opacity = '';
    });

    // And the title it replaced steps back into the trail, so the route is seen to grow.
    const crumbs = stageRef.current?.closest('.dig-board')?.querySelectorAll('.dig-crumb');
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
        { duration: 340, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' },
      )
      .addEventListener('finish', () => back.remove());
  });

  // A new selected track means new columns: every column starts at its top again, and a dig by
  // keyboard keeps the focus in the column it was in, since the card that had it is gone.
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    stage.querySelectorAll<HTMLElement>('.dig-col-cards').forEach((list) => {
      list.scrollTop = 0;
    });
    const want = refocus.current;
    refocus.current = null;
    if (want === null) return;
    const column = stage.querySelector(`[data-pile="${want}"]`);
    const first = column?.querySelector<HTMLElement>('[data-card]') ?? stage.querySelector<HTMLElement>('[data-card]');
    first?.focus({ preventScroll: true });
  }, [currentId]);

  // On a phone the list sits under the columns, so a tap on a row would start a dig far above the
  // finger: bring the top of the board (the trail, the bar, the start of the column) into view, once,
  // after it is drawn. The bar is sticky, so it is the board that is scrolled to, not the bar.
  useEffect(() => {
    if (!scrollToNow.current) return;
    scrollToNow.current = false;
    nowRef.current?.closest('.dig-board')?.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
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

  // The one card in the tab order: the one the arrow keys are on, or else the first card of the table.
  const firstCard = piles.find((p) => p.shown.length > 0)?.shown[0]?.track.id ?? null;
  const rovingId = focusId !== null && piles.some((p) => p.shown.some((c) => c.track.id === focusId)) ? focusId : firstCard;

  /** Arrow keys move between the cards of a column and across to the next column; Enter is the card's own click. */
  const onStageKey = (e: KeyboardEvent): void => {
    const card = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-card]');
    const stage = stageRef.current;
    if (!card || !stage) return;
    const columns = Array.from(stage.querySelectorAll<HTMLElement>('.dig-col'));
    const column = card.closest<HTMLElement>('.dig-col');
    const col = column ? columns.indexOf(column) : -1;
    const cards = column ? Array.from(column.querySelectorAll<HTMLElement>('[data-card]')) : [];
    const row = cards.indexOf(card);
    let next: HTMLElement | undefined;
    if (e.key === 'ArrowDown') next = cards[row + 1];
    else if (e.key === 'ArrowUp') next = cards[row - 1];
    else if (e.key === 'Home') next = cards[0];
    else if (e.key === 'End') next = cards[cards.length - 1];
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const step = e.key === 'ArrowRight' ? 1 : -1;
      // The nearest column that has cards, keeping the row where it can.
      for (let c = col + step; c >= 0 && c < columns.length && next === undefined; c += step) {
        const there = Array.from(columns[c]?.querySelectorAll<HTMLElement>('[data-card]') ?? []);
        if (there.length > 0) next = there[Math.min(row, there.length - 1)];
      }
    } else return;
    e.preventDefault();
    dismissHint(1);
    next?.focus();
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

        <div class="dig-now" ref={nowRef}>
          {current === null ? (
            <p class="dig-now-empty">
              <b>Pick any track in the list.</b> It lands here, and five columns fill up under it, one per jump on the wheel.
            </p>
          ) : (
            <>
              <div class="dig-now-main" key={current.id}>
                <div class={current.key ? 'dig-now-key' : 'dig-now-key none'} title={current.key ? formatKey(current.key, 'musical') : 'nothing to match on'}>
                  {current.key && <KeyGlyph keyCode={current.key} />}
                  <span class="num">{current.key ? formatKey(current.key, notation) : 'no key'}</span>
                </div>
                <h2 class="dig-now-title ellipsis">{current.title}</h2>
                <span class="dig-now-artist ellipsis">{current.artist}</span>
                <span class="dig-now-bpm num">
                  <b>{current.bpm ?? '-'}</b> BPM
                </span>
                {current.genre !== undefined && current.genre !== '' && <span class="dig-now-genre ellipsis muted">{current.genre}</span>}
              </div>
              <button type="button" class="link dig-edit-open" aria-haspopup="dialog" onClick={() => editRef.current?.showModal()}>
                {current.key ? 'Edit key and BPM' : 'Enter a key'}
              </button>
              {(centreNote(current) !== '' || (pitched && current.key)) && (
                <p class="dig-now-extra">
                  {centreNote(current) !== '' && <span class="dig-centre-note">{centreNote(current)}</span>}
                  {pitched && current.key && <span class="dig-centre-pitch">{pitchLine(current.key, pitch, notation)}</span>}
                </p>
              )}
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
                    // On a phone the row picks which column is on screen, so a pill that is not the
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
                per column
                <input
                  type="range"
                  min={2}
                  max={ALL_PER_PILE}
                  step={1}
                  aria-label="Maximum per column"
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
          <div
            class="dig-stage"
            ref={stageRef}
            data-phone={phone ? 'yes' : 'no'}
            data-columns={piles.length}
            onKeyDown={onStageKey}
            onPointerDown={(e) => {
              swipe.current = { active: true, moved: false, x: e.clientX, y: e.clientY };
            }}
            onPointerMove={(e) => {
              const d = swipe.current;
              if (!phone || !d.active) return;
              const dx = e.clientX - d.x;
              const dy = e.clientY - d.y;
              if (!d.moved && Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) {
                d.moved = true;
                d.active = false;
                stepKind(dx < 0 ? 1 : -1);
              }
            }}
            onPointerUp={() => {
              swipe.current.active = false;
              setTimeout(() => {
                swipe.current.moved = false;
              }, 0);
            }}
            onPointerCancel={() => {
              swipe.current.active = false;
            }}
          >
            {piles.map((pile) => (
              <ColumnView
                key={pile.kind.id}
                pile={pile}
                notation={notation}
                hasCurrent={current !== null}
                hasKey={current?.key !== undefined}
                fromKey={digFrom?.key ?? null}
                uncovered={uncovered}
                justFound={justFound}
                rovingId={rovingId}
                swipe={swipe}
                onFocusCard={setFocusId}
                onScrolled={() => dismissHint(1)}
                onPick={(card, node, byKeyboard) => dig(card.track, node, pile.kind.id, false, byKeyboard)}
                pitchRange={props.pitchRange}
                noKeyLock={settings.noKeyLock}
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

/** The record a track sits on and whether the DJ typed it in: the facts under the selected track. */
function centreNote(track: Track): string {
  const parts = [vinylSummary(track)];
  if (track.flags.includes('manual-entry')) parts.push('entered by you');
  return parts.filter((p) => p !== '').join(', ');
}

/** Where the selected track lands at this pitch without key lock; two keys when it sits between them. */
function pitchLine(key: NonNullable<Track['key']>, pitch: number, notation: KeyNotation): string {
  const result = keyAtPitch(key, pitch);
  if (Math.abs(result.centsOff) > BETWEEN_KEYS_CENTS) {
    const lower = formatKey(transpose(key, Math.floor(result.semitones)), notation);
    const upper = formatKey(transpose(key, Math.ceil(result.semitones)), notation);
    return `At ${formatPitch(pitch)} this sits between ${lower} and ${upper}: treat the columns as rough.`;
  }
  return `At ${formatPitch(pitch)} this lands in ${formatKey(result.key, notation)}.`;
}

/**
 * One column: a head in the colour of its jump (mark, name, the key it lands in, how many of its tracks
 * are in tempo) and under it every card that is on the table, in tempo first, then by the smallest
 * pitch it needs, with the ones off tempo last. A column that has more cards than fit scrolls by itself.
 */
function ColumnView(props: {
  pile: Pile;
  notation: KeyNotation;
  hasCurrent: boolean;
  hasKey: boolean;
  /** The key the dig starts from: the sentence of a jump is worded from it, not from the key it lands in. */
  fromKey: KeyCode | null;
  uncovered: ReadonlySet<string>;
  justFound: string | null;
  rovingId: string | null;
  swipe: { current: { moved: boolean } };
  onFocusCard: (id: string) => void;
  onScrolled: () => void;
  onPick: (card: DigCard, node: HTMLElement, byKeyboard: boolean) => void;
  pitchRange: PitchRange;
  noKeyLock: boolean;
}): JSX.Element {
  const { pile } = props;
  const size = pile.shown.length;
  const sentence = props.fromKey ? pile.kind.why(props.fromKey) : pile.kind.name;

  return (
    <section
      class="dig-col"
      data-pile={pile.kind.id}
      style={{ '--kind-colour': `var(--kind-${pile.kind.id})` }}
      aria-label={`${pile.kind.name}${pile.key ? `, ${formatKey(pile.key, props.notation)}` : ''}, ${size} ${plural(size, 'card')}`}
    >
      <header class="dig-col-head" title={sentence}>
        <span class="dig-col-mark num" aria-hidden="true" data-len={pile.kind.tag.length}>
          {pile.kind.tag}
        </span>
        <span class="dig-col-name">{pile.kind.name}</span>
        <span class="num dig-col-key">{pile.key ? formatKey(pile.key, props.notation) : ''}</span>
        <span class="num dig-col-count">
          {props.hasKey ? (
            <>
              <b>{pile.inTempo.length}</b> in tempo of {pile.all.length}
            </>
          ) : (
            'waiting for a track'
          )}
        </span>
        <span class="visually-hidden">{sentence}</span>
      </header>

      <div
        class="dig-col-cards"
        onScroll={(e) => {
          if (e.currentTarget.scrollTop > 0) props.onScrolled();
        }}
      >
        {size === 0 && (
          <p class="dig-col-empty">
            {!props.hasCurrent
              ? pile.kind.name
              : !props.hasKey
                ? 'this track has no key'
                : pile.all.length === 0
                  ? `nothing in ${pile.key ? formatKey(pile.key, props.notation) : 'this key'}`
                  : 'nothing left after the filter'}
          </p>
        )}
        {pile.shown.map((card) => {
          const classes = ['dig-card'];
          if (!isInTempo(card.tempo)) classes.push('off-tempo');
          if (!props.uncovered.has(card.track.id)) classes.push('unseen');
          if (props.justFound === card.track.id) classes.push('found');
          const shift = props.noKeyLock ? keyShiftText(card.track.key, card.tempo, props.notation) : null;
          const tempo = tempoText(card.tempo, props.pitchRange);
          return (
            <button
              key={card.track.id}
              type="button"
              data-card={card.track.id}
              class={classes.join(' ')}
              tabIndex={card.track.id === props.rovingId ? 0 : -1}
              title={`${card.track.title}${card.track.artist === '' ? '' : ` - ${card.track.artist}`}`}
              onFocus={() => props.onFocusCard(card.track.id)}
              onClick={(e) => {
                if (props.swipe.current.moved) return;
                // A click with no pointer behind it (detail 0) is Enter or Space: the focus stays in this column.
                props.onPick(card, e.currentTarget as HTMLElement, e.detail === 0);
              }}
            >
              <span class="ellipsis dig-card-title">{card.track.title}</span>
              <span class="dig-card-sub">
                <span class="ellipsis muted dig-card-artist">{card.track.artist}</span>
                {shift !== null && (
                  <span class="num dig-card-shift" title={`Without key lock, ${tempo} moves the key: ${shift}`}>
                    {shift}
                  </span>
                )}
              </span>
              <span class="dig-card-foot num">
                <span class="dig-card-bpm">{card.track.bpm ?? '-'} BPM</span>
                <span class={isInTempo(card.tempo) ? 'dig-card-tempo' : 'dig-card-tempo off'}>{tempo}</span>
              </span>
            </button>
          );
        })}
        {pile.hidden > 0 && (
          <p class="num muted dig-col-more" title="Raise per column to see more of this one">
            +{pile.hidden.toLocaleString('en')} more
          </p>
        )}
      </div>
    </section>
  );
}
