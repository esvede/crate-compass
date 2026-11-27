/**
 * Harmonic Wheel View
 * Track in midden, matches eromheen op vaste posities per mix-type
 */

const WheelApp = (() => {
  'use strict';

  // === STATE ===
  const state = {
    tracks: [],
    rules: null,
    selectedTrackId: null,
    filters: { search: '' },
    bpmTolerance: 6,
    matchCache: new Map(),

    // Wheel-specific filters
    wheelFilters: {
      // null = all enabled. Otherwise Set of enabled mix-type ids.
      enabledMixTypes: null,
      bpmTolerance: 6,
      maxPerType: 10,
      // 'perfect' / 'compatible' / null: driven by clickable stats
      statFilter: null
    }
  };

  const dom = {};

  /**
   * Mix-type positions rond het centrum.
   * Angle in degrees (0 = top, clockwise).
   * Radius factor: 1.0 = full radius, lower = closer to center.
   *
   * Order matters: array order is used in dynamic redistribution
   * so that the relative "energy axis" is preserved.
   */
  const MIX_POSITIONS = {
    perfectMix:   { angle: 0,    radius: 0.55 },
    plusOne:      { angle: 45,   radius: 0.78 },
    energyBoost:  { angle: 90,   radius: 0.92 },
    diagonalMix:  { angle: 135,  radius: 0.85 },
    moodShifter:  { angle: 180,  radius: 0.95 },
    jawsMix:      { angle: 225,  radius: 0.95 },
    scaleChange:  { angle: 270,  radius: 0.78 },
    minusOne:     { angle: 315,  radius: 0.78 }
  };

  // Fixed order for dynamic redistribution: preserves relative position around the wheel
  const MIX_ORDER = ['perfectMix', 'plusOne', 'energyBoost', 'diagonalMix',
                     'moodShifter', 'jawsMix', 'scaleChange', 'minusOne'];

  /**
   * Compute position for each active mix type.
   * When all 8 are active: use fixed MIX_POSITIONS (semantically placed).
   * With fewer: distribute active types evenly across 360° (start at top).
   *
   * @param {string[]} activeTypes - list of active mix-type ids (any order)
   * @returns {Object} map of type-id to {angle, radius}
   */
  function computeTypePositions(activeTypes) {
    const total = activeTypes.length;
    if (total === 0) return {};
    if (total >= 8) return MIX_POSITIONS;

    // Sort active types per MIX_ORDER so they appear in a stable order around the wheel
    const ordered = MIX_ORDER.filter(t => activeTypes.includes(t));
    const positions = {};
    const angleStep = 360 / total;
    const ringRadius = total === 1 ? 0.88 : 0.85; // with few types, push them further out

    ordered.forEach((type, i) => {
      positions[type] = {
        angle: i * angleStep,
        radius: ringRadius
      };
    });
    return positions;
  }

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
      renderTrackList();
      updateStats();

      window.addEventListener('tracks:changed', handleTracksChanged);
      window.addEventListener('dataset:changed', handleTracksChanged);
    } catch (err) {
      console.error('Failed to init wheel:', err);
      document.querySelector('.wheel-stage').innerHTML =
        '<p style="color: var(--mix-jaws)">Failed to load.</p>';
    }
  }

  function handleTracksChanged() {
    state.tracks = Storage.loadTracks();
    buildMatchCache();
    // If selected track no longer exists, deselect
    if (state.selectedTrackId && !state.tracks.find(t => t.id === state.selectedTrackId)) {
      state.selectedTrackId = null;
      dom.wheel.hidden = true;
      dom.wheelEmpty.hidden = false;
    } else if (state.selectedTrackId) {
      renderWheel(state.selectedTrackId);
    }
    renderTrackList();
    updateStats();
  }

  function cacheDom() {
    dom.trackList = document.getElementById('track-list');
    dom.search = document.getElementById('wheel-search');
    dom.wheel = document.getElementById('wheel');
    dom.wheelEmpty = document.getElementById('wheel-empty');
    dom.wheelSvg = document.getElementById('wheel-svg');
    dom.wheelNodes = document.getElementById('wheel-nodes');
    dom.wheelControls = document.getElementById('wheel-controls');
    dom.mixTypeFilters = document.querySelector('[data-mix-type-filters]');
    dom.bpmToleranceInput = document.getElementById('wheel-bpm-tolerance');
    dom.bpmToleranceValue = document.querySelector('[data-bpm-tolerance-value]');
    dom.maxPerTypeInput = document.getElementById('wheel-max-per-type');
    dom.maxPerTypeValue = document.querySelector('[data-max-per-type-value]');
    dom.statTotal = document.querySelector('[data-stat="total"]');
    dom.statMatches = document.querySelector('[data-stat="matches"]');
    dom.statPerfect = document.querySelector('[data-stat="perfect"]');
    dom.statCompatible = document.querySelector('[data-stat="compatible"]');
    dom.statsContext = document.querySelector('[data-stats-context]');
  }

  function bindEvents() {
    dom.search.addEventListener('input', e => {
      state.filters.search = e.target.value.toLowerCase().trim();
      renderTrackList();
    });

    dom.bpmToleranceInput.addEventListener('input', e => {
      const val = parseInt(e.target.value, 10);
      state.wheelFilters.bpmTolerance = val;
      dom.bpmToleranceValue.textContent = val >= 21 ? 'OFF' : `±${val}`;
      buildMatchCache();
      if (state.selectedTrackId) renderWheel(state.selectedTrackId);
      renderTrackList();
      updateStats();
    });

    // Max per type slider
    dom.maxPerTypeInput.addEventListener('input', e => {
      const val = parseInt(e.target.value, 10);
      state.wheelFilters.maxPerType = val;
      dom.maxPerTypeValue.textContent = val === 10 ? 'All' : String(val);
      if (state.selectedTrackId) renderWheel(state.selectedTrackId);
    });

    // Reset filters button
    document.querySelector('[data-action="reset-filters"]').addEventListener('click', resetWheelFilters);

    // Clickable selection stats: drive mix-type filter
    document.querySelectorAll('[data-stat-filter]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        if (!state.selectedTrackId) return;
        toggleStatFilter(btn.dataset.statFilter);
      });
    });

    // Build mix-type filter chips
    renderMixTypeFilters();

    window.addEventListener('resize', () => {
      if (state.selectedTrackId) renderWheel(state.selectedTrackId);
    });
  }

  function renderMixTypeFilters() {
    if (!dom.mixTypeFilters) return;
    dom.mixTypeFilters.innerHTML = '';
    const enabled = state.wheelFilters.enabledMixTypes;
    Object.entries(state.rules.relationships).forEach(([id, rule]) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wheel-controls__mix-btn';
      btn.dataset.mixType = id;
      const isActive = enabled === null || enabled.has(id);
      if (isActive) btn.classList.add('wheel-controls__mix-btn--active');
      btn.style.setProperty('--mix-color', rule.color);
      btn.innerHTML = `<span class="wheel-controls__mix-symbol">${Utils.escapeHtml(rule.symbol)}</span> ${Utils.escapeHtml(rule.label)}`;
      btn.title = rule.description || '';
      btn.addEventListener('click', () => toggleMixType(id));
      dom.mixTypeFilters.appendChild(btn);
    });
  }

  function toggleMixType(id) {
    if (state.wheelFilters.enabledMixTypes === null) {
      // Switching from "all" to selective: start with all except this one
      state.wheelFilters.enabledMixTypes = new Set(Object.keys(state.rules.relationships));
    }
    const set = state.wheelFilters.enabledMixTypes;
    if (set.has(id)) {
      set.delete(id);
    } else {
      set.add(id);
    }
    // If all are enabled, switch back to "all" sentinel
    if (set.size === Object.keys(state.rules.relationships).length) {
      state.wheelFilters.enabledMixTypes = null;
    } else if (set.size === 0) {
      // Empty selection: re-enable all to avoid total emptiness
      state.wheelFilters.enabledMixTypes = null;
    }
    renderMixTypeFilters();
    if (state.selectedTrackId) renderWheel(state.selectedTrackId);
  }

  function resetWheelFilters() {
    state.wheelFilters.enabledMixTypes = null;
    state.wheelFilters.bpmTolerance = 6;
    state.wheelFilters.maxPerType = 10;
    state.wheelFilters.statFilter = null;
    dom.bpmToleranceInput.value = 6;
    dom.bpmToleranceValue.textContent = '±6';
    dom.maxPerTypeInput.value = 10;
    dom.maxPerTypeValue.textContent = 'All';
    renderMixTypeFilters();
    updateStatFilterIndicator();
    buildMatchCache();
    if (state.selectedTrackId) renderWheel(state.selectedTrackId);
    renderTrackList();
    updateStats();
  }

  /**
   * Klik op een stat in de header. 'perfect' / 'compatible' / 'all' (reset).
   * Toggle: same stat again = off.
   */
  function toggleStatFilter(filterId) {
    if (filterId === 'all' || state.wheelFilters.statFilter === filterId) {
      state.wheelFilters.statFilter = null;
      // Reset mix-type filter (don't reset BPM tolerance / max per type)
      state.wheelFilters.enabledMixTypes = null;
    } else {
      state.wheelFilters.statFilter = filterId;
      if (filterId === 'perfect') {
        state.wheelFilters.enabledMixTypes = new Set(['perfectMix']);
      } else if (filterId === 'compatible') {
        // 'compatible' = key + BPM match. Not via mix-type, but via renderWheel logic.
        state.wheelFilters.enabledMixTypes = null;
      }
    }
    renderMixTypeFilters();
    updateStatFilterIndicator();
    if (state.selectedTrackId) renderWheel(state.selectedTrackId);
  }

  function updateStatFilterIndicator() {
    document.querySelectorAll('[data-stat-filter]').forEach(btn => {
      btn.classList.toggle('app__stat--filter-active',
        btn.dataset.statFilter === state.wheelFilters.statFilter);
    });
  }

  function buildMatchCache() {
    state.matchCache.clear();
    for (const track of state.tracks) {
      if (!track.key) {
        state.matchCache.set(track.id, new Map());
        continue;
      }
      const matches = CamelotMatcher.findMatches(track, state.tracks, {
        bpmTolerance: state.wheelFilters.bpmTolerance
      });
      state.matchCache.set(track.id, new Map(matches.map(m => [m.trackId, m])));
    }
  }

  // === SIDEBAR LIST ===
  function renderTrackList() {
    const filtered = getFilteredTracks();
    dom.trackList.innerHTML = '';

    if (state.tracks.length === 0) {
      dom.trackList.innerHTML = `
        <div class="wheel-sidebar__empty">
          <p>No tracks yet.</p>
          <p>Go to <a href="mixer.html">Mixer</a> to add or import tracks.</p>
        </div>
      `;
      return;
    }

    // Determine matches for currently selected track
    const matchMap = state.selectedTrackId
      ? state.matchCache.get(state.selectedTrackId) || new Map()
      : new Map();

    filtered.forEach(track => {
      const item = createTrackItem(track, matchMap);
      dom.trackList.appendChild(item);
    });

    if (state.selectedTrackId) {
      const activeEl = dom.trackList.querySelector('.track-item--active');
      if (activeEl) activeEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  function createTrackItem(track, matchMap) {
    const item = document.createElement('div');
    item.className = 'track-item';
    item.dataset.trackId = track.id;

    if (!track.key) item.classList.add('track-item--no-key');

    if (state.selectedTrackId === track.id) {
      item.classList.add('track-item--active');
    } else if (state.selectedTrackId && matchMap.has(track.id)) {
      const match = matchMap.get(track.id);
      const rule = state.rules.relationships[match.relationship];
      item.classList.add('track-item--connected');
      item.style.setProperty('--connection-color', rule.color);
    } else if (state.selectedTrackId) {
      item.classList.add('track-item--dimmed');
    }

    const keyHtml = RenderKey.tag(track.key, {
      className: 'track-item__key',
      unknownClassName: 'track-item__key track-item__key--unknown'
    });
    const bpmHtml = `<span class="track-item__bpm">${track.bpm ? Utils.escapeHtml(track.bpm) : '-'}</span>`;

    item.innerHTML = `
      <div class="track-item__info">
        <p class="track-item__title">${Utils.escapeHtml(track.title)}</p>
        <p class="track-item__artist">${Utils.escapeHtml(track.artist)}</p>
      </div>
      <div class="track-item__meta">
        ${keyHtml}
        ${bpmHtml}
      </div>
    `;

    item.addEventListener('click', () => selectTrack(track.id));
    item.addEventListener('contextmenu', e => {
      e.preventDefault();
      e.stopPropagation();
      if (typeof TrackEditor !== 'undefined') {
        TrackEditor.openContextMenu(track.id, e.clientX, e.clientY);
      }
    });

    return item;
  }

  function getFilteredTracks() {
    const search = state.filters.search;
    return state.tracks.filter(track => {
      if (!search) return true;
      const haystack = `${track.title} ${track.artist} ${track.album}`.toLowerCase();
      return haystack.includes(search);
    });
  }

  // === SELECTION ===
  function selectTrack(trackId) {
    if (state.selectedTrackId === trackId) {
      // Deselect
      state.selectedTrackId = null;
      state.wheelFilters.statFilter = null;
      updateStatFilterIndicator();
      dom.wheel.hidden = true;
      dom.wheelEmpty.hidden = false;
      if (dom.wheelControls) dom.wheelControls.hidden = true;
    } else {
      state.selectedTrackId = trackId;
      dom.wheelEmpty.hidden = true;
      dom.wheel.hidden = false;
      if (dom.wheelControls) dom.wheelControls.hidden = false;
      renderWheel(trackId);
    }
    renderTrackList();
    updateStats();
  }

  // === WHEEL RENDERING ===
  function renderWheel(trackId) {
    const sourceTrack = state.tracks.find(t => t.id === trackId);
    if (!sourceTrack) return;

    const matchMap = state.matchCache.get(trackId) || new Map();

    dom.wheelNodes.innerHTML = '';
    dom.wheelSvg.innerHTML = '';

    const wheelRect = dom.wheel.getBoundingClientRect();
    const size = wheelRect.width;
    const cx = size / 2;
    const cy = size / 2;

    // Setup SVG viewBox
    dom.wheelSvg.setAttribute('viewBox', `0 0 ${size} ${size}`);

    // Subtle guide rings
    drawGuideRings(cx, cy, size);

    // Center card (the selected track)
    const centerCard = createCenterCard(sourceTrack);
    dom.wheelNodes.appendChild(centerCard);

    // Filter matches by mix-type and group by relationship
    const enabledMixTypes = state.wheelFilters.enabledMixTypes;
    const compatibleOnly = state.wheelFilters.statFilter === 'compatible';
    const matchesByType = {};
    for (const [matchId, match] of matchMap.entries()) {
      if (enabledMixTypes && !enabledMixTypes.has(match.relationship)) continue;
      if (compatibleOnly && !match.bpmMatch) continue;
      const targetTrack = state.tracks.find(t => t.id === matchId);
      if (!targetTrack) continue;
      if (!matchesByType[match.relationship]) matchesByType[match.relationship] = [];
      matchesByType[match.relationship].push({ match, track: targetTrack });
    }

    // Apply max-per-type limit. Prefer tracks that bpmMatch over those that don't.
    const maxPerType = state.wheelFilters.maxPerType;
    for (const type of Object.keys(matchesByType)) {
      let arr = matchesByType[type];
      if (arr.length > maxPerType) {
        // Sort: bpmMatch true first, then by BPM proximity to source
        const sourceBpm = sourceTrack.bpm;
        arr = arr.slice().sort((a, b) => {
          if (a.match.bpmMatch !== b.match.bpmMatch) return a.match.bpmMatch ? -1 : 1;
          if (sourceBpm == null) return 0;
          const da = Math.abs((a.track.bpm || 0) - sourceBpm);
          const db = Math.abs((b.track.bpm || 0) - sourceBpm);
          return da - db;
        });
        matchesByType[type] = arr.slice(0, maxPerType);
      }
    }

    // Position satellites: compute dynamic positions based on active types
    const maxRadius = size / 2 - 100;
    const activeTypes = Object.keys(matchesByType);
    const positions = computeTypePositions(activeTypes);

    // Number of active mix-types determines how much arc-space each group gets.
    const activeTypeCount = activeTypes.length;
    const arcPerType = activeTypeCount > 0
      ? Math.min(360 / activeTypeCount, 100)
      : 50;

    for (const [relationship, entries] of Object.entries(matchesByType)) {
      const pos = positions[relationship];
      if (!pos) continue;

      const baseAngle = pos.angle;
      const radius = pos.radius * maxRadius;

      // Spread matches:
      // - 1 type → full circle
      // - more types → arc limited to what fits without overlap with neighbours
      const spread = entries.length === 1 ? 0
        : (activeTypeCount === 1
            ? 360 - (360 / entries.length)
            : Math.min(entries.length * 18, arcPerType * 0.75));

      const angleStep = entries.length > 1 ? spread / (entries.length - 1) : 0;
      const startAngle = baseAngle - spread / 2;

      entries.forEach((entry, i) => {
        const angle = entries.length === 1 ? baseAngle : startAngle + i * angleStep;
        const rad = (angle - 90) * Math.PI / 180; // -90 so that 0deg points up
        const x = cx + radius * Math.cos(rad);
        const y = cy + radius * Math.sin(rad);

        // Draw line from center to satellite
        const rule = state.rules.relationships[entry.match.relationship];
        drawConnectionLine(cx, cy, x, y, rule.color);

        // Position the node
        const node = createSatelliteNode(entry.track, entry.match, rule);
        node.style.left = `${(x / size) * 100}%`;
        node.style.top = `${(y / size) * 100}%`;
        dom.wheelNodes.appendChild(node);
      });
    }
  }

  function drawGuideRings(cx, cy, size) {
    const ns = 'http://www.w3.org/2000/svg';
    const maxR = size / 2 - 100;
    [0.55, 0.78, 0.92].forEach(factor => {
      const circle = document.createElementNS(ns, 'circle');
      circle.setAttribute('cx', cx);
      circle.setAttribute('cy', cy);
      circle.setAttribute('r', maxR * factor);
      circle.setAttribute('class', 'wheel__ring');
      dom.wheelSvg.appendChild(circle);
    });
  }

  function drawConnectionLine(x1, y1, x2, y2, color) {
    const ns = 'http://www.w3.org/2000/svg';
    const line = document.createElementNS(ns, 'line');
    line.setAttribute('x1', x1);
    line.setAttribute('y1', y1);
    line.setAttribute('x2', x2);
    line.setAttribute('y2', y2);
    line.setAttribute('class', 'wheel__line');
    line.style.stroke = color;
    dom.wheelSvg.appendChild(line);
  }

  function createCenterCard(track) {
    const el = document.createElement('div');
    el.className = 'wheel-center';

    const keyHtml = RenderKey.tag(track.key, {
      className: 'wheel-center__key',
      unknownClassName: 'wheel-center__key wheel-center__key--unknown'
    });
    const bpmHtml = track.bpm != null ? `${Utils.escapeHtml(track.bpm)} BPM` : 'BPM -';

    el.innerHTML = `
      <p class="wheel-center__label">▸ Selected · ${Utils.escapeHtml(track.duration || '-')}</p>
      <p class="wheel-center__title">${Utils.escapeHtml(track.title)}</p>
      <p class="wheel-center__artist">${Utils.escapeHtml(track.artist)}</p>
      <div class="wheel-center__meta">
        ${keyHtml}
        <span>${bpmHtml}</span>
      </div>
    `;
    return el;
  }

  function createSatelliteNode(track, match, rule) {
    const el = document.createElement('div');
    el.className = 'wheel-node';
    if (!match.bpmMatch) el.classList.add('wheel-node--bpm-warn');
    el.style.setProperty('--node-color', rule.color);
    el.style.setProperty('--node-color-dim', `${rule.color}33`);

    const keyHtml = RenderKey.tag(track.key, {
      className: 'wheel-node__key',
      unknownClassName: 'wheel-node__key wheel-node__key--unknown'
    });
    const bpmText = Utils.escapeHtml(track.bpm != null ? track.bpm : '-');

    el.innerHTML = `
      <span class="wheel-node__mix-type">${Utils.escapeHtml(rule.symbol)} ${Utils.escapeHtml(rule.label)}</span>
      <p class="wheel-node__title">${Utils.escapeHtml(track.title)}</p>
      <p class="wheel-node__artist">${Utils.escapeHtml(track.artist)}</p>
      <div class="wheel-node__bottom">
        ${keyHtml}
        <span>${bpmText} BPM</span>
      </div>
    `;

    el.addEventListener('click', () => selectTrack(track.id));
    el.addEventListener('contextmenu', e => {
      e.preventDefault();
      e.stopPropagation();
      if (typeof TrackEditor !== 'undefined') {
        TrackEditor.openContextMenu(track.id, e.clientX, e.clientY);
      }
    });
    return el;
  }

  // === STATS ===
  function updateStats() {
    dom.statTotal.textContent = state.tracks.length;
    const matchMap = state.selectedTrackId
      ? state.matchCache.get(state.selectedTrackId) || new Map()
      : new Map();

    if (!state.selectedTrackId) {
      dom.statMatches.textContent = '-';
      if (dom.statPerfect) dom.statPerfect.textContent = '-';
      if (dom.statCompatible) dom.statCompatible.textContent = '-';
      if (dom.statsContext) dom.statsContext.classList.remove('app__stats--active');
      return;
    }

    let total = matchMap.size;
    let perfect = 0;
    let compatible = 0;
    for (const m of matchMap.values()) {
      if (m.relationship === 'perfectMix') perfect++;
      if (m.bpmMatch) compatible++;
    }
    dom.statMatches.textContent = total;
    if (dom.statPerfect) dom.statPerfect.textContent = perfect;
    if (dom.statCompatible) dom.statCompatible.textContent = compatible;
    if (dom.statsContext) dom.statsContext.classList.add('app__stats--active');
  }

  // === UTILS ===
  // escapeHtml moved to Utils module

  return { init };
})();

document.addEventListener('DOMContentLoaded', WheelApp.init);
