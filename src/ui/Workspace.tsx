import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { newId } from '../core/id';
import { formatKey, KEY_NOTATION_LABELS } from '../core/keys';
import type { KeyNotation } from '../core/keys';
import { DEFAULT_PITCH_RANGE, pitchRangeLabel, PITCH_RANGES } from '../core/pitch';
import type { PitchRange } from '../core/pitch';
import type { DjSet, Library } from '../core/types';
import { loadSets, loadSettings, saveSets, saveSettings } from '../storage/db';
import { plural, trackLabel, trackMeta } from './format';
import { DigView, newDigSession } from './DigView';
import type { DigSession } from './DigView';
import { Footer } from './Footer';
import { Key } from './Key';
import { KeyWheelView } from './KeyWheelView';
import { Legend } from './Legend';
import { LibraryView } from './LibraryView';
import { EMPTY_PICKER_FILTER } from './pickerList';
import type { PickerFilter } from './pickerList';
import { RecordView } from './RecordView';
import { SetBuilderView } from './SetBuilderView';
import { TABS } from './tabs';
import type { Tab } from './tabs';
import { applyTheme, loadTheme, saveTheme, systemTheme } from './theme';
import type { Theme } from './theme';

const FORMAT_NAMES: Record<Library['report']['format'], string> = {
  'rekordbox-xml': 'rekordbox XML',
  'traktor-nml': 'Traktor NML',
  'virtualdj-xml': 'VirtualDJ database XML',
  csv: 'CSV',
  'discogs-csv': 'Discogs collection CSV',
  m3u: 'M3U playlist',
  demo: 'Demo library',
};

function newSet(): DjSet {
  return { id: newId(), name: 'My set', items: [] };
}

export function Workspace(props: {
  library: Library;
  onReset: () => void;
  onLibraryChange: (library: Library) => void;
  canStore: boolean;
  onClear: () => void;
}): JSX.Element {
  const { library } = props;
  const [tab, setTab] = useState<Tab>('dig');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notation, setNotation] = useState<KeyNotation>('number-letter');
  const [pitchRange, setPitchRange] = useState<PitchRange>(DEFAULT_PITCH_RANGE);
  const [set, setSet] = useState<DjSet>(newSet);
  // The track list on the left is one list on three tabs, so what was typed in it stays when the tab changes.
  const [pickerFilter, setPickerFilter] = useState<PickerFilter>(EMPTY_PICKER_FILTER);
  const [theme, setTheme] = useState<Theme>(() => loadTheme() ?? systemTheme());
  // The dig lives here and not in the Dig tab, so a look at another tab does not wipe the trail.
  const [digSession, setDigSession] = useState<DigSession>(newDigSession);
  const tabRefs = useRef(new Map<Tab, HTMLButtonElement>());
  const panelRef = useRef<HTMLDivElement>(null);
  const focusPanelOnNextTabChange = useRef(false);

  useEffect(() => {
    void loadSets().then((sets) => {
      const first = sets[0];
      if (first) setSet(first);
    });
  }, []);

  // Key notation and pitch range describe the DJ's own gear and habits, not the library in front
  // of them, so they are remembered: picking them again after every reload is a chore.
  useEffect(() => {
    void loadSettings().then((saved) => {
      if (!saved) return;
      if (saved.notation && saved.notation in KEY_NOTATION_LABELS) setNotation(saved.notation as KeyNotation);
      if (saved.pitchRange && (PITCH_RANGES as readonly number[]).includes(saved.pitchRange)) {
        setPitchRange(saved.pitchRange as PitchRange);
      }
    });
  }, []);

  const updateSet = (next: DjSet): void => {
    setSet(next);
    void saveSets([next]);
  };

  const updateNotation = (next: KeyNotation): void => {
    setNotation(next);
    void saveSettings({ notation: next, pitchRange });
  };

  const updatePitchRange = (next: PitchRange): void => {
    setPitchRange(next);
    void saveSettings({ notation, pitchRange: next });
  };

  // Opening the workspace (for example after "Try the demo library") would otherwise leave focus
  // on a button that just unmounted, which falls back to the document body. The panel is tall, so
  // without preventScroll the browser's default scroll-into-view shifts the page down and hides
  // the header the DJ just landed on. A layout effect, so the focus moves in the same commit as the
  // unmount: a plain effect runs after paint, and until then the focus sits on the body.
  useLayoutEffect(() => {
    panelRef.current?.focus({ preventScroll: true });
  }, []);

  // A tab switch triggered by picking a track (library row, wheel zoom list) should carry focus
  // into the panel that opens; a tab switch from the tablist itself should not steal focus away
  // from the tab the DJ is arrowing through. A layout effect for the same reason as above: the row
  // that had the focus is gone in this commit, so the panel takes it before the next paint.
  useLayoutEffect(() => {
    if (!focusPanelOnNextTabChange.current) return;
    focusPanelOnNextTabChange.current = false;
    panelRef.current?.focus();
  }, [tab]);

  // Light or dark is the DJ's own call, remembered; without a choice the system decides.
  useEffect(() => {
    if (loadTheme() !== null) applyTheme(theme);
  }, []);

  const updateTheme = (next: Theme): void => {
    setTheme(next);
    saveTheme(next);
    applyTheme(next);
  };

  const selectAndDig = (id: string): void => {
    setSelectedId(id);
    setTab('dig');
    focusPanelOnNextTabChange.current = true;
  };

  const activateTab = (id: Tab): void => {
    setTab(id);
    tabRefs.current.get(id)?.focus();
  };

  const handleTabKeyDown = (e: KeyboardEvent, id: Tab): void => {
    const index = TABS.findIndex((t) => t.id === id);
    let nextIndex: number | null = null;
    if (e.key === 'ArrowRight') nextIndex = (index + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') nextIndex = (index - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = TABS.length - 1;
    if (nextIndex === null) return;
    e.preventDefault();
    activateTab(TABS[nextIndex]?.id as Tab);
  };

  return (
    <div class="workspace">
      <nav class="tabs" role="tablist" aria-label="View">
        {TABS.map((t) => (
          <button
            key={t.id}
            ref={(el) => {
              if (el) tabRefs.current.set(t.id, el);
              else tabRefs.current.delete(t.id);
            }}
            type="button"
            id={`tab-${t.id}`}
            role="tab"
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            tabindex={tab === t.id ? 0 : -1}
            class={tab === t.id ? 'tab active' : 'tab'}
            onClick={() => activateTab(t.id)}
            onKeyDown={(e) => handleTabKeyDown(e, t.id)}
          >
            {t.label}
          </button>
        ))}
        <label class="muted notation-picker" for="notation">
          Key notation
        </label>
        <select id="notation" value={notation} onChange={(e) => updateNotation(e.currentTarget.value as KeyNotation)}>
          {(Object.keys(KEY_NOTATION_LABELS) as KeyNotation[]).map((n) => (
            <option key={n} value={n}>
              {KEY_NOTATION_LABELS[n]}
            </option>
          ))}
        </select>
        <label class="muted pitch-picker" for="pitch-range">
          Pitch range
        </label>
        <select id="pitch-range" value={pitchRange} onChange={(e) => updatePitchRange(Number(e.currentTarget.value) as PitchRange)}>
          {PITCH_RANGES.map((r) => (
            <option key={r} value={r}>
              {pitchRangeLabel(r)}
            </option>
          ))}
        </select>
        <button
          type="button"
          class="pill theme-toggle"
          aria-label={theme === 'dark' ? 'Switch to the light theme' : 'Switch to the dark theme'}
          onClick={() => updateTheme(theme === 'dark' ? 'light' : 'dark')}
        >
          {theme === 'dark' ? 'Light' : 'Dark'}
        </button>
      </nav>
      <div ref={panelRef} id={`panel-${tab}`} class="panel" role="tabpanel" aria-labelledby={`tab-${tab}`} tabindex={-1}>
        {tab === 'dig' && (
          <DigView
            library={library}
            notation={notation}
            selectedId={selectedId}
            onSelect={setSelectedId}
            session={digSession}
            onSession={setDigSession}
            pitchRange={pitchRange}
            onLibraryChange={props.onLibraryChange}
            filter={pickerFilter}
            onFilter={setPickerFilter}
          />
        )}
        {tab === 'report' && <Report library={library} notation={notation} formatName={FORMAT_NAMES[library.report.format]} onReset={props.onReset} />}
        {tab === 'library' && <LibraryView library={library} notation={notation} selectedId={selectedId} onSelect={selectAndDig} />}
        {tab === 'records' && <RecordView library={library} notation={notation} onSelect={selectAndDig} />}
        {tab === 'wheel' && (
          <KeyWheelView
            library={library}
            notation={notation}
            pitchRange={pitchRange}
            selectedId={selectedId}
            onSelect={setSelectedId}
            filter={pickerFilter}
            onFilter={setPickerFilter}
          />
        )}
        {tab === 'set' && (
          <SetBuilderView
            library={library}
            notation={notation}
            pitchRange={pitchRange}
            set={set}
            onChange={updateSet}
            selectedId={selectedId}
            onSelect={setSelectedId}
            filter={pickerFilter}
            onFilter={setPickerFilter}
          />
        )}
      </div>
      <PrintList library={library} set={set} notation={notation} />
      <Footer canStore={props.canStore} onClear={props.onClear}>
        <Legend pitchRange={pitchRange} />
      </Footer>
    </div>
  );
}

/**
 * The set list as it goes on paper. It lives here, outside the tab panels, because Ctrl+P works on
 * whatever tab the DJ happens to be on: when this only existed inside the set builder, printing
 * from the library put a half dark screenshot of the app on the page instead of the set.
 */
function PrintList(props: { library: Library; set: DjSet; notation: KeyNotation }): JSX.Element {
  const byId = new Map(props.library.tracks.map((t) => [t.id, t]));
  const tracks = props.set.items.map((i) => byId.get(i.trackId)).filter((t): t is NonNullable<typeof t> => !!t);
  return (
    <div class="print-only">
      <h2>{props.set.name || 'My set'}</h2>
      {tracks.length === 0 ? (
        <p>This set is empty. Add tracks on the Set builder tab, then print again.</p>
      ) : (
        <ol>
          {tracks.map((t) => (
            <li key={t.id}>
              {trackLabel(t)} - {trackMeta(t, props.notation)}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function Stat(props: { label: string; value: number; warn?: boolean }): JSX.Element {
  return (
    <div class={props.warn && props.value > 0 ? 'stat warn' : 'stat'}>
      <dt>{props.label}</dt>
      <dd>{props.value.toLocaleString('en')}</dd>
    </div>
  );
}

function Report(props: { library: Library; notation: KeyNotation; formatName: string; onReset: () => void }): JSX.Element {
  const { library, notation } = props;
  const { report } = library;
  const byId = new Map(library.tracks.map((t) => [t.id, t]));
  const name = (id: string): string => {
    const t = byId.get(id);
    return t ? `${t.artist === '' ? '' : `${t.artist}: `}${t.title}${t.bpm === undefined ? '' : ` (${t.bpm} BPM)`}` : id;
  };
  if (library.tracks.length === 0) {
    return (
      <section class="scroll-section">
        <h2>{library.name}</h2>
        <p class="muted">Import report: {props.formatName}</p>
        <p>No tracks found in this file.</p>
        {report.unreadableRows.length > 0 && (
          <p class="muted">
            {report.unreadableRows.length} unreadable {plural(report.unreadableRows.length, 'row')}: the file may be the
            wrong export, or every row is missing a title.
          </p>
        )}
        <button type="button" onClick={props.onReset}>
          Import another file
        </button>
      </section>
    );
  }
  return (
    <section class="scroll-section">
      <h2>{library.name}</h2>
      <p class="muted">Import report: {props.formatName}</p>
      <dl class="stats">
        <Stat label="Tracks" value={report.total} />
        <Stat label="Without key" value={report.withoutKey} warn />
        <Stat label="Without BPM" value={report.withoutBpm} warn />
        <Stat label="Likely half or double BPM" value={report.likelyHalfBpm.length + report.likelyDoubleBpm.length} warn />
        <Stat label="Duplicates" value={report.duplicates.length} warn />
        <Stat label="Unreadable rows" value={report.unreadableRows.length} warn />
        <Stat label="Entered by you" value={library.tracks.filter((t) => t.flags.includes('manual-entry')).length} />
      </dl>

      {report.unreadableKeys > 0 && (
        <p class="muted">
          {report.unreadableKeys} {plural(report.unreadableKeys, 'track')} {plural(report.unreadableKeys, 'has', 'have')}{' '}
          a key we could not read.
        </p>
      )}
      {report.ambiguousKeys > 0 && (
        <p class="muted">
          {report.ambiguousKeys} {plural(report.ambiguousKeys, 'track')} {plural(report.ambiguousKeys, 'has', 'have')} a
          key written as a bare letter in an all caps column: it could be major or minor, so we guessed major.
        </p>
      )}
      {report.likelyHalfBpm.length > 0 && (
        <details>
          <summary>Likely half BPM: the real tempo is probably double</summary>
          <ul>{report.likelyHalfBpm.map((id) => <li key={id}>{name(id)}</li>)}</ul>
        </details>
      )}
      {report.likelyDoubleBpm.length > 0 && (
        <details>
          <summary>Likely double BPM: the real tempo is probably half</summary>
          <ul>{report.likelyDoubleBpm.map((id) => <li key={id}>{name(id)}</li>)}</ul>
        </details>
      )}
      {report.duplicates.length > 0 && (
        <details>
          <summary>Duplicates</summary>
          <ul>{report.duplicates.map((ids) => <li key={ids[0]}>{name(ids[0] as string)}, {ids.length} times</li>)}</ul>
        </details>
      )}
      {report.unreadableRows.length > 0 && (
        <details>
          <summary>Unreadable rows</summary>
          <ul>{report.unreadableRows.map((row) => <li key={row.row}>Row {row.row}: {row.reason}</li>)}</ul>
        </details>
      )}

      <h2>First tracks</h2>
      <div class="table-wrap">
        <table class="fixed">
          <thead>
            <tr>
              <th>Title</th>
              <th class="col-artist-fixed">Artist</th>
              <th class="col-key-fixed">Key</th>
              <th class="num col-bpm-fixed">BPM</th>
              <th class="num col-energy col-bpm-fixed">Energy</th>
              <th class="col-genre col-artist-fixed">Genre</th>
            </tr>
          </thead>
          <tbody>
            {library.tracks.slice(0, 25).map((t) => (
              <tr key={t.id}>
                <td>{t.title}</td>
                <td>{t.artist}</td>
                <td class="key">{t.key ? <Key keyCode={t.key} label={formatKey(t.key, notation)} /> : ''}</td>
                <td class="num">{t.bpm ?? ''}</td>
                <td class="num col-energy">{t.energy ?? ''}</td>
                <td class="col-genre">{t.genre ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p class="muted">
        Showing {Math.min(25, library.tracks.length)} of {library.tracks.length.toLocaleString('en')}. See the full library in the Library tab.
      </p>
      <button type="button" onClick={props.onReset}>
        Import another file
      </button>
    </section>
  );
}
