/**
 * Rekordbox XML importer.
 *
 * Parses a Rekordbox collection XML (File > Export Collection in xml format)
 * and converts it to the legacy track schema.
 *
 * Module: RekordboxImport
 *
 * Public API:
 *   RekordboxImport.parseXml(xmlString) -> { ok, tracks, stats, error }
 */

const RekordboxImport = (() => {
  'use strict';

  // Musical key to Camelot mapping (Mixed In Key standard)
  const KEY_TO_CAMELOT = {
    // Major (B side)
    'C': '8B', 'C#': '3B', 'Db': '3B',
    'D': '10B', 'D#': '5B', 'Eb': '5B',
    'E': '12B', 'F': '7B', 'F#': '2B', 'Gb': '2B',
    'G': '9B', 'G#': '4B', 'Ab': '4B',
    'A': '11B', 'A#': '6B', 'Bb': '6B', 'B': '1B',
    // Minor (A side)
    'Cm': '5A', 'C#m': '12A', 'Dbm': '12A',
    'Dm': '7A', 'D#m': '2A', 'Ebm': '2A',
    'Em': '9A', 'Fm': '4A', 'F#m': '11A', 'Gbm': '11A',
    'Gm': '6A', 'G#m': '1A', 'Abm': '1A',
    'Am': '8A', 'A#m': '3A', 'Bbm': '3A', 'Bm': '10A'
  };

  // System tracks to filter out
  const SYSTEM_NAMES = new Set(['NOISE', 'SINEWAVE', 'SIREN', 'HORN']);

  function normalizeKey(tonality) {
    if (!tonality) return null;
    const t = tonality.trim();
    if (!t) return null;

    // Already Camelot?
    if (/^(1[0-2]|[1-9])[AB]$/i.test(t)) return t.toUpperCase();

    // Direct lookup
    if (KEY_TO_CAMELOT[t]) return KEY_TO_CAMELOT[t];

    // Normalize variants (♯ → #, ♭ → b, " min" → "m", etc.)
    const cleaned = t
      .replace(/♯/g, '#')
      .replace(/♭/g, 'b')
      .replace(/\s*(Minor|mineur|moll)\b/i, 'm')
      .replace(/\s*min\b/i, 'm')
      .replace(/\s*(Major|majeur|dur)\b/i, '')
      .replace(/\s*maj\b/i, '')
      .trim();
    return KEY_TO_CAMELOT[cleaned] || null;
  }

  // Number() or null: "128.00" is 128, "abc", "", "0" and "Infinity" are null.
  function toBpm(raw) {
    if (raw == null || String(raw).trim() === '') return null;
    const n = Number(String(raw).trim().replace(",", "."));   // a Dutch export writes 140,00
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  function totalTimeToDuration(secs) {
    if (!secs) return '';
    try {
      const s = parseInt(secs, 10);
      if (isNaN(s) || s <= 0) return '';
      return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    } catch (_) {
      return '';
    }
  }

  function isSystemTrack(track) {
    const name = (track.getAttribute('Name') || '').toUpperCase().trim();
    const artist = (track.getAttribute('Artist') || '').trim().toLowerCase();
    const label = (track.getAttribute('Label') || '').trim().toLowerCase();
    const kind = track.getAttribute('Kind') || '';
    if (SYSTEM_NAMES.has(name)) return true;
    if (label === 'loopmasters' || artist === 'loopmasters') return true;
    if (artist === 'rekordbox') return true;
    if (!artist && /^wav(-bestand| file)$/i.test(kind.trim())) return true;
    return false;
  }

  function generateId(idx) {
    return `t_rb_${String(idx).padStart(5, '0')}_${Date.now().toString(36).slice(-3)}`;
  }

  /**
   * Parse a Rekordbox XML string and return tracks in legacy schema.
   * @param {string} xmlString
   * @returns {{ok: boolean, tracks: Array, stats: Object, error: string|null}}
   */
  function parseXml(xmlString) {
    let doc;
    try {
      const parser = new DOMParser();
      doc = parser.parseFromString(xmlString, 'application/xml');
    } catch (err) {
      return { ok: false, tracks: [], stats: {}, error: 'Failed to parse XML: ' + err.message };
    }

    // DOMParser returns a parsererror node on failure
    const parseError = doc.querySelector('parsererror');
    if (parseError) {
      return { ok: false, tracks: [], stats: {}, error: 'Invalid XML: the file could not be read' };
    }

    const collection = doc.querySelector('COLLECTION');
    if (!collection) {
      return { ok: false, tracks: [], stats: {}, error: 'No <COLLECTION> element found. Is this a Rekordbox XML?' };
    }

    const trackEls = collection.querySelectorAll('TRACK');
    const stats = {
      totalInXml: trackEls.length,
      skippedSystem: 0,
      skippedNoTitle: 0,
      skippedNoKey: 0,
      unparseableKey: 0,
      imported: 0
    };

    const out = [];
    let idx = 0;
    for (const t of trackEls) {
      if (isSystemTrack(t)) { stats.skippedSystem++; continue; }
      const title = (t.getAttribute('Name') || '').trim();
      const artist = (t.getAttribute('Artist') || '').trim();
      if (!title || !artist) { stats.skippedNoTitle++; continue; }

      const tonality = (t.getAttribute('Tonality') || '').trim();
      const key = normalizeKey(tonality);
      if (tonality && !key) stats.unparseableKey++;

      const bpm = toBpm(t.getAttribute('AverageBpm'));

      idx++;
      out.push({
        id: generateId(idx),
        title: title,
        artist: artist,
        album: (t.getAttribute('Album') || '').trim(),
        duration: totalTimeToDuration(t.getAttribute('TotalTime')),
        bpm: bpm,
        key: key,
        genre: (t.getAttribute('Genre') || '').trim() || null
      });
      stats.imported++;
    }

    return { ok: true, tracks: out, stats, error: null };
  }

  /**
   * Parse a Rekordbox playlist TEXT export (tab-separated, from
   * Playlist > right-click > Export playlist > as txt). Column order varies
   * and headers may be Dutch or English, so we map by header name.
   * Expects an already-decoded string (caller handles UTF-16/UTF-8).
   * @param {string} text
   */
  function parsePlaylistText(text) {
    if (!text) return { ok: false, tracks: [], stats: {}, error: 'Empty file' };
    text = text.replace(/^\uFEFF/, '');
    const lines = text.split(/\r\n|\r|\n/).filter(l => l.length > 0);
    if (lines.length < 2) return { ok: false, tracks: [], stats: {}, error: 'No rows found in playlist export' };

    const header = lines[0].split('\t').map(h => h.trim().toLowerCase());
    const col = (...names) => {
      for (let i = 0; i < header.length; i++) {
        for (const n of names) if (header[i].indexOf(n) !== -1) return i;
      }
      return -1;
    };
    const ci = {
      title: col('titel', 'title', 'track title', 'name'),
      artist: col('artiest', 'artist'),
      genre: col('genre'),
      bpm: col('bpm'),
      duration: col('duur', 'time', 'length', 'duration'),
      key: col('toonsoort', 'key', 'tonality')
    };
    if (ci.title === -1 || ci.artist === -1) {
      return { ok: false, tracks: [], stats: {}, error: 'Could not find Title and Artist columns. Is this a Rekordbox playlist text export?' };
    }

    const stats = { totalRows: lines.length - 1, imported: 0, skippedNoTitle: 0, unparseableKey: 0 };
    const out = [];
    let idx = 0;
    for (let r = 1; r < lines.length; r++) {
      const cells = lines[r].split('\t');
      const get = k => { const i = ci[k]; return (i >= 0 && i < cells.length) ? cells[i].trim() : ''; };
      const title = get('title'), artist = get('artist');
      if (!title || !artist) { stats.skippedNoTitle++; continue; }

      const bpm = toBpm(get('bpm'));

      const keyRaw = get('key');
      const key = normalizeKey(keyRaw);
      if (keyRaw && !key) stats.unparseableKey++;

      idx++;
      out.push({
        id: generateId(idx),
        title: title,
        artist: artist,
        album: '',
        duration: get('duration'),
        bpm: bpm,
        key: key,
        genre: get('genre') || null
      });
      stats.imported++;
    }
    return { ok: true, tracks: out, stats, error: null };
  }

  return { parseXml, parsePlaylistText, normalizeKey };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = RekordboxImport;
}
