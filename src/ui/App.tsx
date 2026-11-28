import { useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { formatKey, KEY_NOTATION_LABELS } from '../core/keys';
import type { KeyNotation } from '../core/keys';
import type { Library } from '../core/types';
import { generateDemoLibrary } from '../demo/generate';
import { buildLibrary, CSV_FIELDS, decodeFile, ImportError, importCsv, prepareImport } from '../import';
import type { CsvField, CsvMapping, CsvTable } from '../import';

const FORMAT_NAMES: Record<Library['report']['format'], string> = {
  'rekordbox-xml': 'rekordbox XML',
  'traktor-nml': 'Traktor NML',
  'virtualdj-xml': 'VirtualDJ database XML',
  csv: 'CSV',
  'discogs-csv': 'Discogs collection CSV',
  m3u: 'M3U playlist',
  demo: 'Demo library',
};

const FIELD_NAMES: Record<CsvField, string> = {
  title: 'Title',
  artist: 'Artist',
  bpm: 'BPM',
  key: 'Key',
  genre: 'Genre',
  energy: 'Energy',
  album: 'Album',
  duration: 'Duration',
  rating: 'Rating',
  label: 'Label',
  year: 'Year',
};

type View =
  | { step: 'start' }
  | { step: 'csv'; name: string; table: CsvTable; mapping: CsvMapping }
  | { step: 'done'; library: Library };

export function App(): JSX.Element {
  const [view, setView] = useState<View>({ step: 'start' });
  const [error, setError] = useState<string | null>(null);

  const fail = (e: unknown): void => {
    setError(e instanceof ImportError ? e.message : 'Something went wrong while reading this file.');
    if (!(e instanceof ImportError)) console.error(e);
  };

  const openFile = async (file: File): Promise<void> => {
    setError(null);
    try {
      const name = file.name.replace(/\.[^.]+$/, '');
      const prepared = prepareImport(decodeFile(new Uint8Array(await file.arrayBuffer())));
      if (prepared.kind === 'csv') setView({ step: 'csv', name, table: prepared.table, mapping: prepared.mapping });
      else setView({ step: 'done', library: buildLibrary(prepared.parsed, { name }) });
    } catch (e) {
      fail(e);
    }
  };

  const reset = (): void => {
    setError(null);
    setView({ step: 'start' });
  };

  return (
    <main>
      <h1>Crate Compass</h1>
      {view.step === 'start' && (
        <Start onFile={openFile} onDemo={() => setView({ step: 'done', library: generateDemoLibrary() })} />
      )}
      {view.step === 'csv' && (
        <CsvConfirm
          table={view.table}
          mapping={view.mapping}
          onChange={(mapping) => setView({ ...view, mapping })}
          onCancel={reset}
          onConfirm={() => {
            try {
              setError(null);
              setView({ step: 'done', library: buildLibrary(importCsv(view.table, view.mapping), { name: view.name }) });
            } catch (e) {
              fail(e);
            }
          }}
        />
      )}
      {view.step === 'done' && <Report library={view.library} onReset={reset} />}
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      <footer class="muted">Your library stays in this browser. Nothing is uploaded.</footer>
    </main>
  );
}

function Start(props: { onFile: (file: File) => void; onDemo: () => void }): JSX.Element {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <section>
      <p class="lead">Drop in a library export and see what fits after each track, and how to get from one to the next.</p>
      <div
        class={over ? 'drop over' : 'drop'}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const file = e.dataTransfer?.files[0];
          if (file) props.onFile(file);
        }}
      >
        <p>Drop a library file here</p>
        <div class="actions">
          <button class="primary" type="button" onClick={() => input.current?.click()}>
            Choose a file
          </button>
          <button type="button" onClick={props.onDemo}>
            Try the demo library
          </button>
        </div>
        <input
          ref={input}
          type="file"
          aria-label="Library file"
          tabIndex={-1}
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            if (file) props.onFile(file);
            e.currentTarget.value = '';
          }}
        />
        <p class="muted">Imports rekordbox XML, Traktor NML, VirtualDJ XML, CSV, Discogs collection CSV, M3U and M3U8.</p>
      </div>
    </section>
  );
}

function CsvConfirm(props: {
  table: CsvTable;
  mapping: CsvMapping;
  onChange: (mapping: CsvMapping) => void;
  onConfirm: () => void;
  onCancel: () => void;
}): JSX.Element {
  const { table, mapping } = props;
  return (
    <section>
      <h2>Check the columns</h2>
      <p class="muted">This is our guess at what each column holds. Change what is wrong, then import.</p>
      <div class="mapping">
        {CSV_FIELDS.map((field) => (
          <div class="field" key={field}>
            <label for={`map-${field}`}>{FIELD_NAMES[field]}</label>
            <select
              id={`map-${field}`}
              value={String(mapping[field] ?? '')}
              onChange={(e) => {
                const value = e.currentTarget.value;
                props.onChange({ ...mapping, [field]: value === '' ? null : Number(value) });
              }}
            >
              <option value="">Not in this file</option>
              {table.headers.map((header, index) => (
                <option key={index} value={String(index)}>
                  {header}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              {table.headers.map((header, index) => (
                <th key={index}>{header}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.slice(0, 5).map((row, r) => (
              <tr key={r}>
                {table.headers.map((_, c) => (
                  <td key={c}>{row[c] ?? ''}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p class="muted">First {Math.min(5, table.rows.length)} of {table.rows.length} rows.</p>
      <div class="actions">
        <button class="primary" type="button" onClick={props.onConfirm}>
          Import {table.rows.length} rows
        </button>
        <button type="button" onClick={props.onCancel}>
          Cancel
        </button>
      </div>
    </section>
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

function Report(props: { library: Library; onReset: () => void }): JSX.Element {
  const { library } = props;
  const { report } = library;
  const [notation, setNotation] = useState<KeyNotation>('number-letter');
  const byId = new Map(library.tracks.map((t) => [t.id, t]));
  const name = (id: string): string => {
    const t = byId.get(id);
    return t ? `${t.artist === '' ? '' : `${t.artist}: `}${t.title}${t.bpm === undefined ? '' : ` (${t.bpm} BPM)`}` : id;
  };
  return (
    <section>
      <h2>{library.name}</h2>
      <p class="muted">Import report: {FORMAT_NAMES[report.format]}</p>
      <dl class="stats">
        <Stat label="Tracks" value={report.total} />
        <Stat label="Without key" value={report.withoutKey} warn />
        <Stat label="Without BPM" value={report.withoutBpm} warn />
        <Stat label="Likely half or double BPM" value={report.likelyHalfBpm.length + report.likelyDoubleBpm.length} warn />
        <Stat label="Duplicates" value={report.duplicates.length} warn />
        <Stat label="Unreadable rows" value={report.unreadableRows.length} warn />
      </dl>

      {report.unreadableKeys > 0 && <p class="muted">{report.unreadableKeys} tracks have a key we could not read.</p>}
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
      <div class="actions">
        <label class="muted" for="notation">
          Key notation
        </label>
        <select id="notation" value={notation} onChange={(e) => setNotation(e.currentTarget.value as KeyNotation)}>
          {(Object.keys(KEY_NOTATION_LABELS) as KeyNotation[]).map((n) => (
            <option key={n} value={n}>
              {KEY_NOTATION_LABELS[n]}
            </option>
          ))}
        </select>
      </div>
      <p />
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Title</th>
              <th>Artist</th>
              <th>Key</th>
              <th class="num">BPM</th>
              <th class="num">Energy</th>
              <th>Genre</th>
            </tr>
          </thead>
          <tbody>
            {library.tracks.slice(0, 25).map((t) => (
              <tr key={t.id}>
                <td>{t.title}</td>
                <td>{t.artist}</td>
                <td class="key">{t.key ? formatKey(t.key, notation) : ''}</td>
                <td class="num">{t.bpm ?? ''}</td>
                <td class="num">{t.energy ?? ''}</td>
                <td>{t.genre ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p class="muted">
        Showing {Math.min(25, library.tracks.length)} of {library.tracks.length.toLocaleString('en')}. The full library view is next.
      </p>
      <button type="button" onClick={props.onReset}>
        Import another file
      </button>
    </section>
  );
}
