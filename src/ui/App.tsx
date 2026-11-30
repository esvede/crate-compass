import { useEffect, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { CSV_FIELDS, ImportError } from '../import';
import type { CsvField, CsvMapping, CsvTable } from '../import';
import type { WorkerRequest, WorkerResponse } from '../import/worker';
import type { Library } from '../core/types';
import { canStoreData, clearAll, loadLibrary, saveLibrary } from '../storage/db';
import { DIG_SETTINGS_KEY, TIPS_KEY } from './digSettings';
import { THEME_KEY } from './theme';
import { plural } from './format';
import { Workspace } from './Workspace';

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
  path: 'Path',
};

/** A demo library bigger than the default, for performance testing and screenshots. Not shown in the UI. */
function demoCountFromUrl(): number {
  const n = Number(new URLSearchParams(location.search).get('demoCount'));
  return Number.isFinite(n) && n > 0 ? n : 300;
}

type View =
  | { step: 'start' }
  | { step: 'importing'; stage: string }
  | { step: 'csv'; name: string; table: CsvTable; mapping: CsvMapping }
  | { step: 'done'; library: Library };

function useImportWorker(): (request: WorkerRequest, onProgress: (stage: string) => void) => Promise<WorkerResponse> {
  const workerRef = useRef<Worker | null>(null);
  useEffect(() => () => workerRef.current?.terminate(), []);

  return (request, onProgress) => {
    if (!workerRef.current) workerRef.current = new Worker(new URL('../import/worker.ts', import.meta.url), { type: 'module' });
    const worker = workerRef.current;
    return new Promise<WorkerResponse>((resolve) => {
      const handleMessage = (event: MessageEvent<WorkerResponse>): void => {
        if (event.data.type === 'progress') {
          onProgress(event.data.stage);
          return;
        }
        worker.removeEventListener('message', handleMessage);
        resolve(event.data);
      };
      worker.addEventListener('message', handleMessage);
      worker.postMessage(request, request.type === 'import' ? [request.bytes] : []);
    });
  };
}

export function App(): JSX.Element {
  const [view, setView] = useState<View>({ step: 'start' });
  const [error, setError] = useState<string | null>(null);
  const [canStore, setCanStore] = useState(true);
  const runWorker = useImportWorker();

  useEffect(() => {
    void canStoreData().then(setCanStore);
  }, []);

  useEffect(() => {
    // Only take over the screen if the DJ has not already started something while this loaded.
    void loadLibrary()
      .then((library) => {
        if (library) setView((v) => (v.step === 'start' ? { step: 'done', library } : v));
      })
      .catch(() => undefined);
  }, []);

  const setStage = (stage: string): void => setView((v) => (v.step === 'importing' ? { step: 'importing', stage } : v));

  const handleResponse = (response: WorkerResponse): void => {
    if (response.type === 'error') {
      setError(response.message);
      setView({ step: 'start' });
      return;
    }
    if (response.type === 'csv') {
      setView({ step: 'csv', name: response.name, table: response.table, mapping: response.mapping });
      return;
    }
    if (response.type === 'library') {
      setView({ step: 'done', library: response.library });
      void saveLibrary(response.library);
    }
  };

  const updateLibrary = (library: Library): void => {
    setView({ step: 'done', library });
    void saveLibrary(library);
  };

  const openFile = async (file: File): Promise<void> => {
    setError(null);
    setView({ step: 'importing', stage: 'Reading the file' });
    const name = file.name.replace(/\.[^.]+$/, '');
    try {
      const bytes = await file.arrayBuffer();
      const response = await runWorker({ type: 'import', name, bytes }, setStage);
      handleResponse(response);
    } catch (e) {
      setError(e instanceof ImportError ? e.message : 'Something went wrong while reading this file.');
      if (!(e instanceof ImportError)) console.error(e);
      setView({ step: 'start' });
    }
  };

  const openDemo = async (): Promise<void> => {
    setError(null);
    setView({ step: 'importing', stage: 'Building the demo library' });
    const response = await runWorker({ type: 'demo', count: demoCountFromUrl() }, setStage);
    handleResponse(response);
  };

  const confirmCsv = async (table: CsvTable, mapping: CsvMapping, name: string): Promise<void> => {
    setError(null);
    setView({ step: 'importing', stage: 'Importing tracks' });
    const response = await runWorker({ type: 'import-csv', name, table, mapping }, setStage);
    handleResponse(response);
  };

  const reset = (): void => {
    setError(null);
    setView({ step: 'start' });
  };

  const clearMyData = async (): Promise<void> => {
    if (!window.confirm('Clear your library and every saved set? This cannot be undone.')) return;
    await clearAll();
    try {
      globalThis.localStorage?.removeItem(DIG_SETTINGS_KEY);
      globalThis.localStorage?.removeItem(THEME_KEY);
      globalThis.localStorage?.removeItem(TIPS_KEY);
    } catch {
      // No storage to clear.
    }
    setError(null);
    setView({ step: 'start' });
  };

  return (
    <main>
      <h1>Crate Compass</h1>
      {view.step === 'start' && <Start onFile={openFile} onDemo={openDemo} />}
      {view.step === 'importing' && <Importing stage={view.stage} />}
      {view.step === 'csv' && (
        <CsvConfirm
          table={view.table}
          mapping={view.mapping}
          onChange={(mapping) => setView({ ...view, mapping })}
          onCancel={reset}
          onConfirm={() => void confirmCsv(view.table, view.mapping, view.name)}
        />
      )}
      {view.step === 'done' && <Workspace library={view.library} onReset={reset} onLibraryChange={updateLibrary} />}
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      <footer class="muted">
        {canStore
          ? 'Your library stays in this browser. Nothing is uploaded.'
          : 'This browser will not keep your library for this page, so it is gone when you close the tab. Allow site data for it, or use a normal window.'}{' '}
        <button type="button" class="link" onClick={() => void clearMyData()}>
          Clear my data
        </button>
      </footer>
    </main>
  );
}

function Importing(props: { stage: string }): JSX.Element {
  return (
    <section class="importing" aria-live="polite">
      <div class="spinner" aria-hidden="true" />
      <p>{props.stage || 'Importing...'}</p>
    </section>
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
  if (table.rows.length === 0) {
    return (
      <section>
        <h2>No tracks found</h2>
        <p class="muted">This file has a header row but no tracks under it. Check the export and try again.</p>
        <button type="button" onClick={props.onCancel}>
          Back
        </button>
      </section>
    );
  }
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
      <p class="muted">
        First {Math.min(5, table.rows.length)} of {table.rows.length} {plural(table.rows.length, 'row')}.
      </p>
      <div class="actions">
        <button class="primary" type="button" onClick={props.onConfirm}>
          Import {table.rows.length} {plural(table.rows.length, 'row')}
        </button>
        <button type="button" onClick={props.onCancel}>
          Cancel
        </button>
      </div>
    </section>
  );
}
