/**
 * Mixer page: grid view met harmonic match overlay.
 *
 * Module: App
 * Dependencies: Utils, CamelotMatcher, Storage, Filters, RenderKey, TrackEditor (optional)
 */

const App = (() => {
  'use strict';

  // === STATE ===
  const state = {
    tracks: [],
    rules: null,
    lockedTrackId: null,
    bpmTolerance: 6,
    matchCache: new Map(),

    // Active stat filter when hovering/locked: null | 'perfect' | 'compatible'
    statFilter: null,

    // Hover throttling
    pendingFrame: null,
    pendingTrackId: null,
    pendingIsLocked: false
  };

  const dom = {};

  // === INIT ===
  async function init() {
    try {
      const rulesData = await fetch('data/camelot-rules.json').then(r => r.json());
      state.rules = rulesData;
      state.bpmTolerance = rulesData.meta.bpmTolerance ?? 6;
      await Storage.seedDemoIfEmpty(() => fetch('data/demo-collection.json').then(r => r.json()));
      state.tracks = Storage.loadTracks();
      buildMatchCache();

      cacheDom();
      bindEvents();
      renderLegend();
      renderTracks();
      updateStats();

      window.addEventListener('tracks:changed', handleTracksChanged);
      window.addEventListener('dataset:changed', () => {
        handleTracksChanged();
      });
    } catch (err) {
      console.error('Failed to initialize:', err);
      document.querySelector('.app__main').innerHTML =
        '<div class="empty-state">Failed to load. Check console.</div>';
    }
  }

  function handleTracksChanged() {
    state.tracks = Storage.loadTracks();
    buildMatchCache();
    renderTracks();
    updateStats();
  }

  function cacheDom() {
    dom.grid = document.querySelector('.grid');
    dom.canvas = document.querySelector('.grid__canvas');
    dom.legend = document.querySelector('.legend');
    dom.legendList = document.querySelector('.legend__list');
    dom.legendToggle = document.querySelector('.legend__toggle');
    dom.statTotal = document.querySelector('[data-stat="total"]');
    dom.statVisible = document.querySelector('[data-stat="visible"]');
    dom.statKeyed = document.querySelector('[data-stat="keyed"]');
    dom.statMatches = document.querySelector('[data-stat="matches"]');
    dom.statPerfect = document.querySelector('[data-stat="perfect"]');
    dom.statCompatible = document.querySelector('[data-stat="compatible"]');
    dom.statsContext = document.querySelector('[data-stats-context]');
  }

  // === FILTERS ===
  // (Filter UI removed: the Matches/Perfect/Compatible buttons handle in-view filtering.)

  // === EVENTS ===
  function bindEvents() {
    dom.legendToggle.addEventListener('click', () => {
      dom.legend.classList.toggle('legend--collapsed');
      const isCollapsed = dom.legend.classList.contains('legend--collapsed');
      dom.legendToggle.textContent = isCollapsed ? '+' : '−';
    });

    // Toolbar Add Track button (in the More menu)
    const toolbarAddBtn = document.getElementById('add-track-btn');
    if (toolbarAddBtn) {
      toolbarAddBtn.addEventListener('click', () => TrackEditor.openAddModal());
    }

    // The More menu is a <details>: close it on a choice, an outside click or Escape
    const menu = document.querySelector('[data-toolbar-menu]');
    if (menu) {
      menu.addEventListener('click', e => {
        if (e.target.closest('.toolbar__item')) menu.open = false;
      });
      // capture: also when another control (the dataset menu) stops the click
      document.addEventListener('click', e => {
        if (menu.open && !menu.contains(e.target)) menu.open = false;
      }, true);
      document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && menu.open) {
          menu.open = false;
          menu.querySelector('summary').focus();
        }
      });
    }

    // Clickable selection stats: toggle filters
    document.querySelectorAll('[data-stat-filter]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        if (!state.lockedTrackId && !document.querySelector('.card--hovered')) return;
        const filterId = btn.dataset.statFilter;
        toggleStatFilter(filterId);
      });
    });

    document.addEventListener('click', e => {
      if (!e.target.closest('.card') && !e.target.closest('[data-stat-filter]') && state.lockedTrackId) {
        unlockCard();
      }
    });

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && state.lockedTrackId) unlockCard();
    });

    window.addEventListener('resize', () => {
      const activeId = state.lockedTrackId || document.querySelector('.card--hovered')?.dataset.trackId;
      if (activeId) drawConnections(activeId);
    });
  }

  /**
   * Toggle een stat-based filter.
   * 'all' = reset; 'perfect' / 'compatible' = toggle.
   */
  function toggleStatFilter(filterId) {
    if (filterId === 'all' || state.statFilter === filterId) {
      state.statFilter = null;
    } else {
      state.statFilter = filterId;
    }
    // Re-apply visual state with the new filter
    const activeId = state.lockedTrackId || document.querySelector('.card--hovered')?.dataset.trackId;
    if (activeId) {
      applyConnectionState(activeId, !!state.lockedTrackId);
    }
    updateStatFilterIndicator();
  }

  function updateStatFilterIndicator() {
    document.querySelectorAll('[data-stat-filter]').forEach(btn => {
      btn.classList.toggle('app__stat--filter-active',
        btn.dataset.statFilter === state.statFilter);
    });
  }

  // === MATCH CACHE ===
  function buildMatchCache() {
    state.matchCache.clear();
    for (const track of state.tracks) {
      if (!track.key) {
        state.matchCache.set(track.id, new Map());
        continue;
      }
      const matches = CamelotMatcher.findMatches(track, state.tracks, {
        bpmTolerance: state.bpmTolerance
      });
      state.matchCache.set(track.id, new Map(matches.map(m => [m.trackId, m])));
    }
  }

  // === FILTERING ===
  function getFilteredTracks() {
    return state.tracks;
  }

  // === RENDERING ===
  function renderTracks() {
    dom.grid.innerHTML = '';

    if (state.tracks.length === 0) {
      dom.grid.innerHTML = `
        <div class="empty-state">
          <p class="empty-state__title">No tracks yet</p>
          <p class="empty-state__hint">Import your Rekordbox collection or a playlist. It stays in this browser.</p>
          <div class="empty-state__actions">
            <button class="btn btn--primary" type="button" data-ie-action="import-rekordbox">Import Rekordbox</button>
            <button class="btn btn--ghost" type="button" data-ie-action="import-playlist">Import playlist</button>
          </div>
        </div>
      `;
      dom.grid.appendChild(dom.canvas);
      return;
    }

    const filtered = getFilteredTracks();
    if (filtered.length === 0) {
      dom.grid.innerHTML = '<div class="empty-state">No tracks match these filters</div>';
      dom.grid.appendChild(dom.canvas);
      return;
    }

    filtered.forEach(track => dom.grid.appendChild(createCard(track)));

    if (!dom.grid.contains(dom.canvas)) {
      dom.grid.appendChild(dom.canvas);
    }

    // Restore lock state if still valid
    if (state.lockedTrackId) {
      const stillVisible = filtered.find(t => t.id === state.lockedTrackId);
      if (stillVisible) {
        applyConnectionState(state.lockedTrackId, true);
      } else {
        state.lockedTrackId = null;
      }
    }
  }

  function createCard(track) {
    const card = document.createElement('article');
    card.className = 'card';
    card.dataset.trackId = track.id;
    if (!track.key) card.classList.add('card--no-key');

    const keyHtml = RenderKey.tag(track.key, {
      className: 'card__key',
      unknownClassName: 'card__key card__key--unknown'
    });

    const bpmText = track.bpm != null ? track.bpm : '-';
    const durText = track.duration || '-';

    card.innerHTML = `
      <span class="card__lock-indicator" title="Locked"></span>
      <div class="card__header">
        <div class="card__title-block">
          <h3 class="card__title">${Utils.escapeHtml(track.title)}</h3>
          <p class="card__artist">${Utils.escapeHtml(track.artist)}</p>
        </div>
        ${keyHtml}
      </div>
      <div class="card__meta">
        <span class="card__meta-item"><span class="card__meta-label">BPM</span> ${Utils.escapeHtml(bpmText)}</span>
        <span class="card__meta-item"><span class="card__meta-label">LEN</span> ${Utils.escapeHtml(durText)}</span>
      </div>
      <span class="card__connection-badge" data-badge></span>
      <button class="card__edit" type="button" data-edit aria-label="Edit track">&#8942;</button>
    `;

    card.addEventListener('mouseenter', () => {
      if (!state.lockedTrackId) scheduleConnectionState(track.id, false);
    });
    card.addEventListener('mouseleave', () => {
      if (!state.lockedTrackId) scheduleClearConnectionState();
    });
    card.addEventListener('click', e => {
      e.stopPropagation();
      handleCardClick(track.id);
    });
    card.addEventListener('contextmenu', e => {
      e.preventDefault();
      e.stopPropagation();
      if (typeof TrackEditor !== 'undefined') {
        TrackEditor.openContextMenu(track.id, e.clientX, e.clientY);
      }
    });

    const editBtn = card.querySelector('[data-edit]');
    if (editBtn) {
      editBtn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        if (typeof TrackEditor !== 'undefined') {
          const r = editBtn.getBoundingClientRect();
          TrackEditor.openContextMenu(track.id, r.left, r.bottom);
        }
      });
    }

    return card;
  }

  function renderLegend() {
    dom.legendList.innerHTML = '';
    Object.entries(state.rules.relationships).forEach(([key, rule]) => {
      const item = document.createElement('div');
      item.className = 'legend__item';
      item.innerHTML = `
        <span class="legend__item-dot" style="background: ${rule.color};"></span>
        <span class="legend__item-label">${Utils.escapeHtml(rule.label)}</span>
        <span class="legend__item-symbol">${Utils.escapeHtml(rule.symbol)}</span>
      `;
      dom.legendList.appendChild(item);
    });
  }

  // === LOCK / HOVER STATE ===
  function handleCardClick(trackId) {
    if (state.lockedTrackId === trackId) {
      unlockCard();
    } else {
      state.lockedTrackId = trackId;
      applyConnectionState(trackId, true);
    }
  }

  function unlockCard() {
    state.lockedTrackId = null;
    clearConnectionState();
  }

  function scheduleConnectionState(trackId, isLocked) {
    state.pendingTrackId = trackId;
    state.pendingIsLocked = isLocked;
    if (state.pendingFrame !== null) return;
    state.pendingFrame = requestAnimationFrame(() => {
      state.pendingFrame = null;
      if (state.pendingTrackId !== null) {
        applyConnectionState(state.pendingTrackId, state.pendingIsLocked);
      }
    });
  }

  function scheduleClearConnectionState() {
    state.pendingTrackId = null;
    if (state.pendingFrame !== null) return;
    state.pendingFrame = requestAnimationFrame(() => {
      state.pendingFrame = null;
      if (state.pendingTrackId === null) clearConnectionState();
    });
  }

  function applyConnectionState(trackId, isLocked) {
    const sourceTrack = state.tracks.find(t => t.id === trackId);
    if (!sourceTrack) return;
    const matchMap = state.matchCache.get(trackId) || new Map();
    const visibleCards = document.querySelectorAll('.card');

    visibleCards.forEach(card => {
      const id = card.dataset.trackId;
      resetCardState(card);

      if (id === trackId) {
        card.classList.add(isLocked ? 'card--locked' : 'card--hovered');
      } else if (matchMap.has(id)) {
        const match = matchMap.get(id);

        // Apply stat filter: als perfect/compatible actief: dim al de rest
        if (state.statFilter === 'perfect' && match.relationship !== 'perfectMix') {
          card.classList.add('card--dimmed');
          return;
        }
        if (state.statFilter === 'compatible' && !match.bpmMatch) {
          card.classList.add('card--dimmed');
          return;
        }

        card.classList.add('card--connected');
        const rule = state.rules.relationships[match.relationship];
        card.style.setProperty('--connection-color', rule.color);
        card.style.setProperty('--connection-color-dim', `${rule.color}33`);

        const badge = card.querySelector('[data-badge]');
        if (badge) {
          const label = match.bpmMatch
            ? `${rule.symbol} ${rule.label}`
            : `${rule.symbol} ${rule.label} ⚠`;
          badge.textContent = label;
          badge.style.background = rule.color;
        }
      } else {
        card.classList.add('card--dimmed');
      }
    });

    drawConnections(trackId);
    updateHoverStats(trackId, matchMap);
  }

  function resetCardState(card) {
    card.classList.remove('card--hovered', 'card--locked', 'card--connected', 'card--dimmed');
    card.style.removeProperty('--connection-color');
    card.style.removeProperty('--connection-color-dim');
    const badge = card.querySelector('[data-badge]');
    if (badge) {
      badge.textContent = '';
      badge.style.removeProperty('background');
    }
  }

  function clearConnectionState() {
    document.querySelectorAll('.card').forEach(resetCardState);
    clearConnections();
    clearHoverStats();
    state.statFilter = null;
    updateStatFilterIndicator();
  }

  // === SVG PATHS ===
  function drawConnections(sourceId) {
    clearConnections();
    const sourceCard = document.querySelector(`[data-track-id="${sourceId}"]`);
    if (!sourceCard) return;

    const gridRect = dom.grid.getBoundingClientRect();
    dom.canvas.setAttribute('width', gridRect.width);
    dom.canvas.setAttribute('height', gridRect.height);
    dom.canvas.setAttribute('viewBox', `0 0 ${gridRect.width} ${gridRect.height}`);

    const sourceRect = sourceCard.getBoundingClientRect();
    const sourceX = sourceRect.left - gridRect.left + sourceRect.width / 2;
    const sourceY = sourceRect.top - gridRect.top + sourceRect.height / 2;

    document.querySelectorAll('.card--connected').forEach(target => {
      const targetRect = target.getBoundingClientRect();
      const targetX = targetRect.left - gridRect.left + targetRect.width / 2;
      const targetY = targetRect.top - gridRect.top + targetRect.height / 2;
      const color = target.style.getPropertyValue('--connection-color') || 'var(--color-accent)';
      dom.canvas.appendChild(createPath(sourceX, sourceY, targetX, targetY, color));
    });

    dom.canvas.classList.add('grid__canvas--active');
  }

  function createPath(x1, y1, x2, y2, color) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    const dx = x2 - x1, dy = y2 - y1;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const curve = Math.min(distance * 0.2, 60);
    const cx1 = x1 + dx * 0.35;
    const cy1 = y1 + dy * 0.1 - curve;
    const cx2 = x1 + dx * 0.65;
    const cy2 = y1 + dy * 0.9 - curve;
    const d = `M ${x1} ${y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${x2} ${y2}`;
    path.setAttribute('d', d);
    path.setAttribute('class', 'grid__path grid__path--visible');
    path.style.stroke = color;
    return path;
  }

  function clearConnections() {
    dom.canvas.innerHTML = '';
    dom.canvas.classList.remove('grid__canvas--active');
  }

  // === STATS ===
  function updateStats() {
    const filtered = getFilteredTracks();
    const keyed = state.tracks.filter(t => t.key).length;
    if (dom.statTotal) dom.statTotal.textContent = state.tracks.length;
    if (dom.statVisible) dom.statVisible.textContent = filtered.length;
    if (dom.statKeyed) dom.statKeyed.textContent = `${keyed}/${state.tracks.length}`;
  }

  /**
   * Header stats voor een gehoverde / gelockte track.
   * Total = alle harmonisch matchende tracks
   * Perfect = perfect mix (same key)
   * Compatible = key-match EN bpm binnen tolerantie
   */
  function updateHoverStats(trackId, matchMap) {
    if (!dom.statsContext) return;
    const total = matchMap.size;
    let perfect = 0;
    let compatible = 0;
    for (const m of matchMap.values()) {
      if (m.relationship === 'perfectMix') perfect++;
      if (m.bpmMatch) compatible++;
    }
    if (dom.statMatches) dom.statMatches.textContent = total;
    if (dom.statPerfect) dom.statPerfect.textContent = perfect;
    if (dom.statCompatible) dom.statCompatible.textContent = compatible;
    dom.statsContext.classList.add('app__stats--active');
  }

  function clearHoverStats() {
    if (!dom.statsContext) return;
    dom.statsContext.classList.remove('app__stats--active');
    if (dom.statMatches) dom.statMatches.textContent = '-';
    if (dom.statPerfect) dom.statPerfect.textContent = '-';
    if (dom.statCompatible) dom.statCompatible.textContent = '-';
  }

  return { init };
})();

document.addEventListener('DOMContentLoaded', App.init);
