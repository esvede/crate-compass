import type { Library } from '../core/types';
import { generateDemoLibrary } from '../demo/generate';
import type { CsvMapping, CsvTable } from './csv';
import { importCsv } from './csv';
import { decodeFile, ImportError, prepareImport } from './index';
import { buildLibrary } from './report';

/**
 * Runs the whole import pipeline off the main thread: decoding, format detection, parsing and the
 * import report. A rekordbox XML of 10,000 tracks used to freeze the tab; here the tab stays
 * responsive no matter the library size.
 */

export type WorkerRequest =
  | { type: 'import'; name: string; bytes: ArrayBuffer }
  | { type: 'import-csv'; name: string; table: CsvTable; mapping: CsvMapping }
  | { type: 'demo'; count: number };

export type WorkerResponse =
  | { type: 'progress'; stage: string }
  | { type: 'library'; library: Library }
  | { type: 'csv'; name: string; table: CsvTable; mapping: CsvMapping }
  | { type: 'error'; message: string };

// Inside a worker, `self` is the worker's own global scope: postMessage and addEventListener take
// no target origin, unlike the same names on `Window`. `Worker` is the closest lib.dom.d.ts shape
// for that, and lets this file type-check under the project's shared (DOM) tsconfig lib list.
const ctx = self as unknown as Worker;

function send(message: WorkerResponse): void {
  ctx.postMessage(message);
}

ctx.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  try {
    if (request.type === 'demo') {
      send({ type: 'progress', stage: 'Building the demo library' });
      send({ type: 'library', library: generateDemoLibrary(request.count) });
      return;
    }
    if (request.type === 'import-csv') {
      send({ type: 'progress', stage: 'Importing tracks' });
      const library = buildLibrary(importCsv(request.table, request.mapping), { name: request.name });
      send({ type: 'library', library });
      return;
    }
    send({ type: 'progress', stage: 'Reading the file' });
    const text = decodeFile(new Uint8Array(request.bytes));
    send({ type: 'progress', stage: 'Matching tracks' });
    const prepared = prepareImport(text);
    if (prepared.kind === 'csv') {
      send({ type: 'csv', name: request.name, table: prepared.table, mapping: prepared.mapping });
      return;
    }
    send({ type: 'progress', stage: 'Building the import report' });
    send({ type: 'library', library: buildLibrary(prepared.parsed, { name: request.name }) });
  } catch (e) {
    const message = e instanceof ImportError ? e.message : 'Something went wrong while reading this file.';
    if (!(e instanceof ImportError)) console.error(e);
    send({ type: 'error', message });
  }
});
