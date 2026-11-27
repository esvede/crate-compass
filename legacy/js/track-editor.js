/**
 * TrackEditor
 * Right-click context menu op cards/items, plus modal voor add/edit/delete.
 *
 * Dependencies:
 *   - Storage (storage.js)
 *   - CamelotMatcher (camelot.js, for key validation)
 *
 * Triggers a 'tracks:changed' window event when data is modified
 * so any open view can refresh itself.
 */

const TrackEditor = (() => {
  'use strict';

  const state = {
    contextMenuEl: null,
    modalEl: null,
    editingTrackId: null
  };

  // === INIT ===
  function init() {
    buildContextMenu();
    buildModal();

    // Close context menu on any click outside
    document.addEventListener('click', () => closeContextMenu());
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        closeContextMenu();
        closeModal();
      }
    });
  }

  // === CONTEXT MENU ===
  function buildContextMenu() {
    const el = document.createElement('div');
    el.className = 'context-menu';
    el.hidden = true;
    el.innerHTML = `
      <button class="context-menu__item" data-action="edit">
        <span class="context-menu__icon">✎</span> Edit Track
      </button>
      <button class="context-menu__item context-menu__item--danger" data-action="delete">
        <span class="context-menu__icon">×</span> Delete Track
      </button>
    `;
    document.body.appendChild(el);
    state.contextMenuEl = el;

    el.addEventListener('click', e => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      e.stopPropagation();
      const action = btn.dataset.action;
      const trackId = state.contextMenuEl.dataset.trackId;
      closeContextMenu();
      if (action === 'edit') openEditModal(trackId);
      if (action === 'delete') handleDelete(trackId);
    });
  }

  function openContextMenu(trackId, x, y) {
    if (!state.contextMenuEl) return;
    const menu = state.contextMenuEl;
    menu.dataset.trackId = trackId;
    menu.hidden = false;

    // Position with viewport-safe clamping
    requestAnimationFrame(() => {
      const rect = menu.getBoundingClientRect();
      const maxX = window.innerWidth - rect.width - 8;
      const maxY = window.innerHeight - rect.height - 8;
      menu.style.left = `${Math.min(x, maxX)}px`;
      menu.style.top = `${Math.min(y, maxY)}px`;
    });
  }

  function closeContextMenu() {
    if (state.contextMenuEl) state.contextMenuEl.hidden = true;
  }

  // === MODAL ===
  function buildModal() {
    const el = document.createElement('div');
    el.className = 'modal';
    el.hidden = true;
    el.innerHTML = `
      <div class="modal__backdrop" data-close></div>
      <div class="modal__panel" role="dialog" aria-modal="true">
        <header class="modal__header">
          <h2 class="modal__title" data-title>Add Track</h2>
          <button class="modal__close" type="button" data-close aria-label="Close">×</button>
        </header>
        <form class="modal__form" id="track-form">
          <div class="modal__grid">
            <label class="modal__field modal__field--wide">
              <span class="modal__label">Title *</span>
              <input type="text" name="title" required autocomplete="off">
            </label>
            <label class="modal__field modal__field--wide">
              <span class="modal__label">Artist *</span>
              <input type="text" name="artist" required autocomplete="off">
            </label>
            <label class="modal__field modal__field--wide">
              <span class="modal__label">Album</span>
              <input type="text" name="album" autocomplete="off">
            </label>
            <label class="modal__field">
              <span class="modal__label">Key <span class="modal__hint">(Camelot, e.g. 8A)</span></span>
              <input type="text" name="key" placeholder="8A" maxlength="3" autocomplete="off">
            </label>
            <label class="modal__field">
              <span class="modal__label">BPM</span>
              <input type="number" name="bpm" min="40" max="220" step="0.1" placeholder="128" autocomplete="off">
            </label>
            <label class="modal__field">
              <span class="modal__label">Duration <span class="modal__hint">(mm:ss)</span></span>
              <input type="text" name="duration" placeholder="3:45" pattern="[0-9]{1,2}:[0-9]{2}" autocomplete="off">
            </label>
            <label class="modal__field">
              <span class="modal__label">Genre</span>
              <input type="text" name="genre" placeholder="uk-garage" autocomplete="off" list="genre-suggestions">
              <datalist id="genre-suggestions"></datalist>
            </label>
          </div>
          <div class="modal__error" data-error hidden></div>
          <footer class="modal__footer">
            <button type="button" class="btn btn--ghost" data-close>Cancel</button>
            <button type="submit" class="btn btn--primary" data-submit>Save</button>
          </footer>
        </form>
      </div>
    `;
    document.body.appendChild(el);
    state.modalEl = el;

    el.querySelectorAll('[data-close]').forEach(btn =>
      btn.addEventListener('click', closeModal)
    );

    el.querySelector('#track-form').addEventListener('submit', e => {
      e.preventDefault();
      handleFormSubmit(e.target);
    });
  }

  function openAddModal() {
    state.editingTrackId = null;
    populateGenreSuggestions();
    setModalTitle('Add Track');
    resetForm();
    showModal();
  }

  function openEditModal(trackId) {
    const tracks = Storage.loadTracks();
    const track = tracks.find(t => t.id === trackId);
    if (!track) return;

    state.editingTrackId = trackId;
    populateGenreSuggestions();
    setModalTitle('Edit Track');
    fillForm(track);
    showModal();
  }

  function showModal() {
    state.modalEl.hidden = false;
    // Focus first field
    requestAnimationFrame(() => {
      const first = state.modalEl.querySelector('input[name="title"]');
      if (first) first.focus();
    });
  }

  function closeModal() {
    if (state.modalEl) state.modalEl.hidden = true;
    state.editingTrackId = null;
    setError(null);
  }

  function setModalTitle(text) {
    const el = state.modalEl.querySelector('[data-title]');
    if (el) el.textContent = text;
  }

  function resetForm() {
    const form = state.modalEl.querySelector('#track-form');
    form.reset();
  }

  function fillForm(track) {
    const form = state.modalEl.querySelector('#track-form');
    form.elements.title.value = track.title || '';
    form.elements.artist.value = track.artist || '';
    form.elements.album.value = track.album || '';
    form.elements.key.value = track.key || '';
    form.elements.bpm.value = track.bpm || '';
    form.elements.duration.value = track.duration || '';
    form.elements.genre.value = track.genre || '';
  }

  function setError(message) {
    const el = state.modalEl.querySelector('[data-error]');
    if (!el) return;
    if (message) {
      el.textContent = message;
      el.hidden = false;
    } else {
      el.textContent = '';
      el.hidden = true;
    }
  }

  function populateGenreSuggestions() {
    const dl = state.modalEl.querySelector('#genre-suggestions');
    if (!dl) return;
    const tracks = Storage.loadTracks();
    const genres = [...new Set(tracks.map(t => t.genre).filter(g => typeof g === 'string' && g))].sort();
    dl.textContent = '';
    for (const g of genres) {
      const opt = document.createElement('option');
      opt.value = g;
      dl.appendChild(opt);
    }
  }

  // === FORM SUBMIT ===
  function handleFormSubmit(form) {
    setError(null);
    const fd = new FormData(form);
    const title = (fd.get('title') || '').trim();
    const artist = (fd.get('artist') || '').trim();
    if (!title || !artist) {
      setError('Title and Artist are required');
      return;
    }

    const keyRaw = (fd.get('key') || '').trim().toUpperCase();
    let key = null;
    if (keyRaw) {
      const parsed = CamelotMatcher.parseKey(keyRaw);
      if (!parsed) {
        setError('Key must be Camelot notation like "8A" or "11B" (1-12 + A or B)');
        return;
      }
      key = CamelotMatcher.formatKey(parsed);
    }

    const bpmRaw = (fd.get('bpm') || '').trim();
    let bpm = null;
    if (bpmRaw) {
      bpm = parseFloat(bpmRaw);
      if (isNaN(bpm) || bpm < 40 || bpm > 220) {
        setError('BPM must be a number between 40 and 220');
        return;
      }
    }

    const duration = (fd.get('duration') || '').trim();
    if (duration && !/^\d{1,2}:\d{2}$/.test(duration)) {
      setError('Duration must be in mm:ss format');
      return;
    }

    const trackData = {
      title,
      artist,
      album: (fd.get('album') || '').trim(),
      duration: duration || '',
      bpm: bpm,
      key: key,
      genre: (fd.get('genre') || '').trim() || null
    };

    const tracks = Storage.loadTracks();
    if (state.editingTrackId) {
      // Update existing
      const idx = tracks.findIndex(t => t.id === state.editingTrackId);
      if (idx === -1) {
        setError('Track not found');
        return;
      }
      tracks[idx] = { ...tracks[idx], ...trackData };
    } else {
      // Add new
      trackData.id = Storage.generateTrackId();
      tracks.push(trackData);
    }

    const saved = Storage.saveTracks(tracks);
    if (!saved) {
      setError(Storage.saveErrorMessage());
      return;
    }
    closeModal();
    dispatchChanged();
  }

  // === DELETE ===
  function handleDelete(trackId) {
    const tracks = Storage.loadTracks();
    const track = tracks.find(t => t.id === trackId);
    if (!track) return;
    const confirmed = window.confirm(
      `Delete "${track.title}" by ${track.artist}?\nThis cannot be undone.`
    );
    if (!confirmed) return;
    const next = tracks.filter(t => t.id !== trackId);
    if (!Storage.saveTracks(next)) {
      alert(Storage.saveErrorMessage());
      return;
    }
    dispatchChanged();
  }

  // === EVENTS ===
  function dispatchChanged() {
    window.dispatchEvent(new CustomEvent('tracks:changed'));
  }

  return {
    init,
    openContextMenu,
    openAddModal,
    openEditModal,
    closeModal
  };
})();

document.addEventListener('DOMContentLoaded', TrackEditor.init);
