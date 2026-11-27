/**
 * Storage layer with multi-dataset support.
 *
 * Datasets are independent track collections, each in its own localStorage key.
 * One dataset is "active" and is read by the tools.
 *
 * Module: Storage
 *
 * Public API:
 *   // Track operations (act on the active dataset)
 *   Storage.loadTracks()                   -> Track[]
 *   Storage.saveTracks(tracks)             -> boolean
 *   Storage.clearTracks()                  -> boolean
 *   Storage.exportJson()                   -> string
 *   Storage.importJson(json, options)      -> { ok, count, error }
 *   Storage.generateTrackId()              -> string
 *
 *   // Import safety
 *   Storage.normalizeTrack(raw)            -> Track|null (every import goes through this)
 *   Storage.normalizeTracks(list)          -> Track[]
 *   Storage.getLastError()                 -> null | 'quota' | 'error'
 *   Storage.saveErrorMessage()             -> string (an honest sentence for a failed save)
 *
 *   // First visit
 *   Storage.isFirstVisit()                 -> boolean
 *   Storage.seedDemoIfEmpty(fetchJson)     -> Promise<boolean>
 *
 *   // Dataset operations
 *   Storage.getActiveDatasetId()           -> string
 *   Storage.setActiveDataset(id)           -> boolean
 *   Storage.listDatasets()                 -> Dataset[]
 *   Storage.getDataset(id)                 -> Dataset
 *   Storage.createDataset(name)            -> Dataset
 *   Storage.renameDataset(id, name)        -> boolean
 *   Storage.deleteDataset(id)              -> boolean
 *
 * Dispatches 'dataset:changed' on window when active dataset switches.
 * Dispatches 'tracks:changed' on window when track data is modified.
 */

const Storage = (() => {
  'use strict';

  const KEY_DATASETS_INDEX = 'legacy.datasets.v1';
  const KEY_ACTIVE_DATASET = 'legacy.activeDataset.v1';
  const KEY_TRACKS_PREFIX  = 'legacy.tracks.v1.';
  const SCHEMA_VERSION = '1.0.0';
  const DEFAULT_DATASET_ID = 'default';
  const DEFAULT_DATASET_NAME = 'My Tracks';
  const MAX_TEXT = 200;   // longest title, artist, album, genre or dataset name we keep
  const MAX_ID = 64;

  // === ERRORS ===
  // 'quota' when the browser storage is full, 'error' for anything else (blocked storage, private mode).
  let lastError = null;

  function errorKind(err) {
    if (!err) return 'error';
    const name = err.name || '';
    if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || err.code === 22 || err.code === 1014) return 'quota';
    return 'error';
  }

  function getLastError() { return lastError; }

  /** A short, honest sentence for a failed save, for an alert or a form. */
  function saveErrorMessage() {
    if (lastError === 'quota') {
      return 'Your browser storage is full, so nothing was saved. Delete a dataset you no longer need and try again.';
    }
    return 'This browser did not let the tool save, so nothing was saved. Private mode or blocked site data can cause this.';
  }

  function readKey(key) {
    try { return localStorage.getItem(key); } catch (_) { return null; }
  }

  function writeKey(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (err) {
      lastError = errorKind(err);
      return false;
    }
  }

  // === DATASET INDEX ===
  function loadIndex() {
    try {
      const raw = localStorage.getItem(KEY_DATASETS_INDEX);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      console.error('Failed to load dataset index:', err);
      return [];
    }
  }

  function saveIndex(index) {
    return writeKey(KEY_DATASETS_INDEX, JSON.stringify(index));
  }

  function listDatasets() {
    const index = loadIndex();
    if (index.length === 0) {
      // First run: an empty default dataset, only in memory. The index is written with the first real save,
      // so a first visit stays recognisable (and gets the demo set, see seedDemoIfEmpty).
      return [{ id: DEFAULT_DATASET_ID, name: DEFAULT_DATASET_NAME, createdAt: 0 }];
    }
    return index;
  }

  /** Write the in-memory default index before the first real save. */
  function ensureIndex() {
    if (loadIndex().length === 0) return saveIndex(listDatasets());
    return true;
  }

  function getDataset(id) {
    return loadIndex().find(d => d.id === id) || null;
  }

  function getActiveDatasetId() {
    let active = readKey(KEY_ACTIVE_DATASET);
    const datasets = listDatasets();
    if (!active || !datasets.some(d => d.id === active)) {
      active = datasets[0].id;
      writeKey(KEY_ACTIVE_DATASET, active);   // blocked storage: the id still works for this page
    }
    return active;
  }

  function setActiveDataset(id) {
    const datasets = listDatasets();
    if (!datasets.some(d => d.id === id)) return false;
    if (!writeKey(KEY_ACTIVE_DATASET, id)) return false;
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent('dataset:changed', { detail: { id } }));
    }
    return true;
  }

  function createDataset(name) {
    const trimmedName = text(name) || 'Untitled';
    const index = listDatasets();
    // Generate unique id from name slug
    const baseSlug = trimmedName.toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '').slice(0, 40) || 'dataset';
    let id = baseSlug;
    let n = 2;
    while (index.some(d => d.id === id)) {
      id = `${baseSlug}-${n++}`;
    }
    const dataset = { id, name: trimmedName, createdAt: Date.now() };
    index.push(dataset);
    if (!saveIndex(index)) return null;
    return dataset;
  }

  function renameDataset(id, newName) {
    const trimmed = text(newName);
    if (!trimmed) return false;
    const index = listDatasets();
    const ds = index.find(d => d.id === id);
    if (!ds) return false;
    ds.name = trimmed;
    return saveIndex(index);
  }

  function deleteDataset(id) {
    let index = loadIndex();
    if (index.length <= 1) return false; // keep at least one
    index = index.filter(d => d.id !== id);
    if (!saveIndex(index)) return false;
    try { localStorage.removeItem(KEY_TRACKS_PREFIX + id); } catch (_) {}
    // If active was deleted, switch to first remaining
    if (readKey(KEY_ACTIVE_DATASET) === id) {
      setActiveDataset(index[0].id);
    }
    return true;
  }

  /** Remove a dataset that was just created for an import that could not be saved. */
  function dropDataset(id) {
    const index = loadIndex().filter(d => d.id !== id);
    if (index.length) saveIndex(index);
    try { localStorage.removeItem(KEY_TRACKS_PREFIX + id); } catch (_) {}
  }

  // === TRACK OPERATIONS (active dataset) ===
  function loadTracks() {
    try {
      const id = getActiveDatasetId();
      const raw = localStorage.getItem(KEY_TRACKS_PREFIX + id);
      if (!raw) return [];
      const data = JSON.parse(raw);
      return Array.isArray(data) ? data : [];
    } catch (err) {
      console.error('Storage.loadTracks failed:', err);
      return [];
    }
  }

  function saveTracks(tracks) {
    lastError = null;
    try {
      if (!Array.isArray(tracks)) { lastError = 'error'; return false; }
      if (!ensureIndex()) return false;
      const id = getActiveDatasetId();
      localStorage.setItem(KEY_TRACKS_PREFIX + id, JSON.stringify(tracks));
      return true;
    } catch (err) {
      lastError = errorKind(err);
      console.error('Storage.saveTracks failed:', err);
      return false;
    }
  }

  function clearTracks() {
    try {
      const id = getActiveDatasetId();
      localStorage.removeItem(KEY_TRACKS_PREFIX + id);
      return true;
    } catch (err) {
      console.error('Storage.clearTracks failed:', err);
      return false;
    }
  }

  function exportJson() {
    const tracks = loadTracks();
    const activeId = getActiveDatasetId();
    const ds = getDataset(activeId);
    const payload = {
      meta: {
        version: SCHEMA_VERSION,
        title: ds ? ds.name : 'Tracklist Export',
        exportedAt: new Date().toISOString(),
        trackCount: tracks.length
      },
      tracks: tracks
    };
    return JSON.stringify(payload, null, 2);
  }

  // === NORMALIZE ===
  // Every import (XML, txt, JSON) goes through here: known fields only, bpm as a number or null,
  // the key as Camelot (via CamelotMatcher.parseKey) or null, strings without control characters and capped.
  function text(value, max) {
    if (value == null) return '';
    return String(value).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max || MAX_TEXT);
  }

  function camelot() {
    if (typeof CamelotMatcher !== 'undefined') return CamelotMatcher;
    if (typeof require === 'function') return require('./camelot.js');
    return null;
  }

  function normalizeKey(value) {
    if (value == null || value === '') return null;
    const cm = camelot();
    const parsed = cm ? cm.parseKey(String(value)) : null;
    return parsed ? cm.formatKey(parsed) : null;
  }

  function normalizeBpm(value) {
    if (value == null || value === '') return null;
    const n = Number(value);
    if (!Number.isFinite(n) || n < 20 || n > 400) return null;
    return Math.round(n * 100) / 100;
  }

  function normalizeTrack(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const title = text(raw.title);
    if (!title) return null;
    const duration = text(raw.duration, 9);
    const genre = text(raw.genre);
    const id = text(raw.id, MAX_ID).replace(/[^A-Za-z0-9_.:-]/g, '_');
    return {
      id: id || generateTrackId(),
      title,
      artist: text(raw.artist),
      album: text(raw.album),
      duration: /^\d{1,3}:\d{2}$/.test(duration) ? duration : '',
      bpm: normalizeBpm(raw.bpm),
      key: normalizeKey(raw.key),
      genre: genre || null
    };
  }

  /** Normalize a list: drops what is not a track and gives a repeated id a fresh one. */
  function normalizeTracks(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    for (const raw of list) {
      const t = normalizeTrack(raw);
      if (!t) continue;
      while (seen.has(t.id)) t.id = generateTrackId();
      seen.add(t.id);
      out.push(t);
    }
    return out;
  }

  /**
   * Import JSON.
   * options.merge: true = merge with existing, false (default) = replace
   * options.datasetId: if provided, import into specific dataset (else: active)
   */
  function importJson(jsonString, options = {}) {
    const merge = options.merge === true;
    try {
      const data = JSON.parse(jsonString);
      let incoming;
      if (Array.isArray(data)) {
        incoming = data;
      } else if (data && Array.isArray(data.tracks)) {
        incoming = data.tracks;
      } else {
        return { ok: false, count: 0, error: 'Invalid format: expected a tracks array' };
      }

      const valid = normalizeTracks(incoming);
      if (valid.length === 0) {
        return { ok: false, count: 0, error: 'No valid tracks found' };
      }

      // Optionally switch to target dataset before saving
      if (options.datasetId && options.datasetId !== getActiveDatasetId()) {
        if (!setActiveDataset(options.datasetId)) {
          return { ok: false, count: 0, error: 'Target dataset not found' };
        }
      }

      let finalTracks;
      if (merge) {
        const existing = loadTracks();
        const existingIds = new Set(existing.map(t => t.id));
        const newOnes = valid.filter(t => !existingIds.has(t.id));
        finalTracks = [...existing, ...newOnes];
      } else {
        finalTracks = valid;
      }

      const saved = saveTracks(finalTracks);
      if (!saved) return { ok: false, count: 0, error: saveErrorMessage() };
      return { ok: true, count: valid.length };
    } catch (err) {
      return { ok: false, count: 0, error: err.message };
    }
  }

  function generateTrackId() {
    const ts = Date.now().toString(36).slice(-4);
    const rnd = Math.random().toString(36).slice(2, 7);
    return `t_${ts}${rnd}`;
  }

  // === FIRST VISIT ===
  /** True when this browser has never stored a dataset index for the tools. */
  function isFirstVisit() {
    try { return localStorage.getItem(KEY_DATASETS_INDEX) === null; } catch (_) { return false; }
  }

  /**
   * Store the demo collection, only when the index is empty (a first visit).
   * fetchJson: () => Promise<object>. Resolves to true when the demo was stored.
   */
  async function seedDemoIfEmpty(fetchJson) {
    if (!isFirstVisit()) return false;
    let data;
    try { data = await fetchJson(); } catch (_) { return false; }
    if (!isFirstVisit()) return false;   // another tab was quicker
    const tracks = normalizeTracks(data && Array.isArray(data.tracks) ? data.tracks : []);
    if (!tracks.length) return false;
    const ds = { id: 'demo', name: text(data.meta && data.meta.title) || 'Demo Collection', createdAt: Date.now() };
    if (!writeKey(KEY_TRACKS_PREFIX + ds.id, JSON.stringify(tracks))) return false;
    if (!saveIndex([ds]) || !writeKey(KEY_ACTIVE_DATASET, ds.id)) {
      try {
        localStorage.removeItem(KEY_TRACKS_PREFIX + ds.id);
        localStorage.removeItem(KEY_DATASETS_INDEX);
      } catch (_) {}
      return false;
    }
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent('dataset:changed', { detail: { id: ds.id } }));
    }
    return true;
  }

  return {
    // tracks
    loadTracks, saveTracks, clearTracks, exportJson, importJson, generateTrackId,
    // import safety
    normalizeTrack, normalizeTracks, getLastError, saveErrorMessage,
    // first visit
    isFirstVisit, seedDemoIfEmpty,
    // datasets
    listDatasets, getDataset, getActiveDatasetId, setActiveDataset,
    createDataset, renameDataset, deleteDataset, dropDataset
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = Storage;
}
