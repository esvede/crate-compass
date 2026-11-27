/**
 * Import/Export controller
 * Hangt aan knoppen met data-ie-action="import-json" / "import-rekordbox" / "import-playlist" / "export-json" / "clear-all"
 *
 * Every import goes through Storage.normalizeTracks, every save is checked: when the browser storage is full or
 * blocked, the user gets an honest message and nothing half-done stays behind.
 */

const ImportExport = (() => {
  'use strict';

  function init() {
    document.addEventListener('click', e => {
      const btn = e.target.closest('[data-ie-action]');
      if (!btn) return;
      const action = btn.dataset.ieAction;
      if (action === 'export-json') exportJson();
      if (action === 'import-json') triggerImport();
      if (action === 'import-rekordbox') triggerRekordboxImport();
      if (action === 'import-playlist') triggerPlaylistImport();
      if (action === 'clear-all') clearAll();
    });
  }

  function exportJson() {
    const tracks = Storage.loadTracks();
    if (tracks.length === 0) {
      alert('No tracks to export.');
      return;
    }
    const json = Storage.exportJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tracks-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  /**
   * Merge or replace, when the target already has tracks. Cancel never overwrites:
   * the first question is MERGE (OK) or not; only a second, explicit OK replaces.
   * Returns 'merge', 'replace' or null (stop, nothing changes).
   */
  function chooseMode(existingCount, targetName, confirmFn) {
    if (!existingCount) return 'replace';
    const merge = confirmFn(
      `"${targetName}" already has ${existingCount} tracks.\n\n` +
      `OK = MERGE: keep them and add the new ones\n` +
      `Cancel = do not merge`
    );
    if (merge) return 'merge';
    const replace = confirmFn(
      `Replace all ${existingCount} tracks in "${targetName}" with the imported ones?\n\n` +
      `OK = REPLACE (cannot be undone)\n` +
      `Cancel = stop, nothing changes`
    );
    return replace ? 'replace' : null;
  }

  /**
   * Store tracks in a NEW dataset and make it active. On a failed save the new dataset is removed again and the
   * previous one stays active. Returns { ok, dataset, error }.
   */
  function saveIntoNewDataset(name, tracks) {
    const previous = Storage.getActiveDatasetId();
    const dataset = Storage.createDataset(name);
    if (!dataset) return { ok: false, dataset: null, error: Storage.saveErrorMessage() };
    if (!Storage.setActiveDataset(dataset.id) || !Storage.saveTracks(tracks)) {
      const error = Storage.saveErrorMessage();
      Storage.setActiveDataset(previous);
      Storage.dropDataset(dataset.id);
      return { ok: false, dataset: null, error };
    }
    return { ok: true, dataset, error: null };
  }

  function triggerImport() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      if (!file) return;
      try {
        const text = await file.text();

        // Detect title from incoming file (for default naming)
        let suggestedName = '';
        try {
          const parsed = JSON.parse(text);
          if (parsed && parsed.meta && parsed.meta.title) suggestedName = String(parsed.meta.title).slice(0, 80);
        } catch (_) {}

        // Step 1: choose target dataset
        const datasets = Storage.listDatasets();
        const active = Storage.getActiveDatasetId();
        const activeName = (datasets.find(d => d.id === active) || {}).name || 'current';

        const choice = window.prompt(
          `Import target:\n\n` +
          `Type "new" to create a new dataset for these tracks.\n` +
          `Type "current" to import into the active dataset ("${activeName}").\n\n` +
          `Existing datasets: ${datasets.map(d => `"${d.name}"`).join(', ')}\n` +
          `Type an exact dataset name to import into that dataset.`,
          'new'
        );
        if (choice === null) return; // user cancelled

        let targetId;
        let createdId = null;
        const trimmed = choice.trim().toLowerCase();
        if (trimmed === 'new' || trimmed === '') {
          const name = window.prompt('Name for the new dataset:', suggestedName || 'Imported');
          if (!name) return;
          const ds = Storage.createDataset(name);
          if (!ds) { alert(Storage.saveErrorMessage()); return; }
          targetId = createdId = ds.id;
        } else if (trimmed === 'current') {
          targetId = active;
        } else {
          const match = datasets.find(d => d.name.toLowerCase() === trimmed);
          if (!match) {
            alert(`No dataset called "${choice}" found.`);
            return;
          }
          targetId = match.id;
        }

        // Step 2: merge or replace if target has tracks (Cancel never overwrites)
        const existingCount = (() => {
          try {
            const raw = localStorage.getItem(`legacy.tracks.v1.${targetId}`);
            const parsed = raw ? JSON.parse(raw) : [];
            return Array.isArray(parsed) ? parsed.length : 0;
          } catch (_) { return 0; }
        })();
        const targetName = (Storage.getDataset(targetId) || {}).name || 'this dataset';
        const mode = chooseMode(existingCount, targetName, msg => window.confirm(msg));
        if (!mode) return;
        const merge = mode === 'merge';

        const result = Storage.importJson(text, { merge, datasetId: targetId });
        if (result.ok) {
          // Switch to the target dataset to see the result
          Storage.setActiveDataset(targetId);
          alert(`Imported ${result.count} tracks${merge ? ' (merged)' : ''} into "${Storage.getDataset(targetId).name}".`);
          window.dispatchEvent(new CustomEvent('tracks:changed'));
        } else {
          if (createdId) {
            Storage.setActiveDataset(active);
            Storage.dropDataset(createdId);
          }
          alert(`Import failed: ${result.error}`);
        }
      } catch (err) {
        alert(`Failed to read file: ${err.message}`);
      }
    });
    input.click();
  }

  /**
   * Rekordbox XML import: ALTIJD naar een nieuwe dataset (veiligheid).
   * Prompts for a name, parsed via the RekordboxImport module.
   */
  function triggerRekordboxImport() {
    if (typeof RekordboxImport === 'undefined') {
      alert('Rekordbox importer not loaded.');
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.xml,text/xml,application/xml';
    input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const result = RekordboxImport.parseXml(text);
        if (!result.ok) {
          alert(`Rekordbox import failed:\n${result.error}`);
          return;
        }
        const tracks = Storage.normalizeTracks(result.tracks);
        if (tracks.length === 0) {
          alert('No tracks found in XML.');
          return;
        }

        // Default name: filename minus extension
        const defaultName = file.name.replace(/\.xml$/i, '').slice(0, 80) || 'Rekordbox Import';
        const name = window.prompt(
          `Found ${tracks.length} tracks in XML.\n` +
          `Skipped: ${result.stats.skippedSystem} system, ${result.stats.skippedNoTitle} without title or artist\n` +
          (result.stats.unparseableKey > 0 ? `${result.stats.unparseableKey} tracks had unparseable keys (imported without key)\n` : '') +
          `\nName for new dataset:`,
          defaultName
        );
        if (!name) return;

        const saved = saveIntoNewDataset(name, tracks);
        if (!saved.ok) {
          alert(`Rekordbox import not saved.\n${saved.error}`);
          return;
        }
        alert(
          `Imported ${tracks.length} tracks into "${saved.dataset.name}".\n` +
          `${tracks.filter(t => t.key).length} with key.`
        );
        window.dispatchEvent(new CustomEvent('tracks:changed'));
      } catch (err) {
        alert(`Failed to read XML: ${err.message}`);
      }
    });
    input.click();
  }

  /** Decode a playlist export: Rekordbox often writes UTF-16 with a byte order mark. */
  function decodePlaylist(buf) {
    const bytes = new Uint8Array(buf);
    let enc = 'utf-8';
    if (bytes[0] === 0xFF && bytes[1] === 0xFE) enc = 'utf-16le';
    else if (bytes[0] === 0xFE && bytes[1] === 0xFF) enc = 'utf-16be';
    return new TextDecoder(enc).decode(buf);
  }

  /**
   * Rekordbox playlist TEXT import (.txt): always to a NEW dataset.
   * Rekordbox can only export a playlist as txt/m3u8; the txt holds the
   * metadata we need. Files are often UTF-16, so we detect the encoding.
   */
  function triggerPlaylistImport() {
    if (typeof RekordboxImport === 'undefined' || !RekordboxImport.parsePlaylistText) {
      alert('Playlist importer not loaded.');
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.txt,.tsv,.csv,text/plain';
    input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      if (!file) return;
      try {
        const text = decodePlaylist(await file.arrayBuffer());

        const result = RekordboxImport.parsePlaylistText(text);
        if (!result.ok) { alert(`Playlist import failed:\n${result.error}`); return; }
        const tracks = Storage.normalizeTracks(result.tracks);
        if (tracks.length === 0) { alert('No tracks found in playlist.'); return; }

        const defaultName = file.name.replace(/\.(txt|tsv|csv)$/i, '').slice(0, 80) || 'Playlist';
        const name = window.prompt(
          `Found ${tracks.length} tracks in playlist.\n` +
          (result.stats.unparseableKey > 0 ? `${result.stats.unparseableKey} had unparseable keys (imported without key)\n` : '') +
          `\nName for new dataset:`,
          defaultName
        );
        if (!name) return;

        const saved = saveIntoNewDataset(name, tracks);
        if (!saved.ok) {
          alert(`Playlist import not saved.\n${saved.error}`);
          return;
        }
        alert(
          `Imported ${tracks.length} tracks into "${saved.dataset.name}".\n` +
          `${tracks.filter(t => t.key).length} with key.`
        );
        window.dispatchEvent(new CustomEvent('tracks:changed'));
      } catch (err) {
        alert(`Failed to read playlist: ${err.message}`);
      }
    });
    input.click();
  }

  function clearAll() {
    const tracks = Storage.loadTracks();
    if (tracks.length === 0) return;
    const ok = window.confirm(
      `Delete ALL ${tracks.length} tracks?\nThis cannot be undone.\n\n` +
      `Tip: export to JSON first if you want a backup.`
    );
    if (!ok) return;
    Storage.clearTracks();
    window.dispatchEvent(new CustomEvent('tracks:changed'));
  }

  return { init, chooseMode, saveIntoNewDataset, decodePlaylist };
})();

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', ImportExport.init);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = ImportExport;
}
