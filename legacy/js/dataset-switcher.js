/**
 * Dataset switcher: dropdown UI to select the active dataset
 * and to create, rename or delete datasets.
 *
 * Module: DatasetSwitcher
 *
 * Mounts onto any element with [data-dataset-switcher].
 * Example:
 *   <div data-dataset-switcher></div>
 */

const DatasetSwitcher = (() => {
  'use strict';

  const state = {
    container: null,
    menu: null,
    open: false
  };

  function init() {
    state.container = document.querySelector('[data-dataset-switcher]');
    if (!state.container) return;

    // Make sure at least one dataset exists
    Storage.listDatasets();

    render();

    window.addEventListener('dataset:changed', render);
    window.addEventListener('tracks:changed', updateCounts);
    document.addEventListener('click', e => {
      if (!state.container.contains(e.target) && state.open) closeMenu();
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && state.open) closeMenu();
    });
  }

  function render() {
    const activeId = Storage.getActiveDatasetId();
    const datasets = Storage.listDatasets();
    const active = datasets.find(d => d.id === activeId) || datasets[0];

    state.container.innerHTML = `
      <button class="ds-switcher__trigger" type="button" data-ds-toggle title="Switch dataset / manage datasets">
        <span class="ds-switcher__label">Dataset</span>
        <span class="ds-switcher__name">${Utils.escapeHtml(active.name)}</span>
        <span class="ds-switcher__caret">▾</span>
      </button>
    `;
    state.container.querySelector('[data-ds-toggle]').addEventListener('click', e => {
      e.stopPropagation();
      toggleMenu();
    });
  }

  function toggleMenu() {
    state.open ? closeMenu() : openMenu();
  }

  function openMenu() {
    if (state.menu) closeMenu();
    const activeId = Storage.getActiveDatasetId();
    const datasets = Storage.listDatasets();
    const trackCount = (id) => {
      // Lightweight count without loading every dataset's full track array twice;
      // we only need to count tracks in the active set frequently. For others,
      // read directly from localStorage for the badge.
      try {
        const raw = localStorage.getItem(`legacy.tracks.v1.${id}`);
        if (!raw) return 0;
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.length : 0;
      } catch (_) {
        return 0;
      }
    };

    const menu = document.createElement('div');
    menu.className = 'ds-switcher__menu';

    // Dataset list
    const list = document.createElement('div');
    list.className = 'ds-switcher__list';
    datasets.forEach(ds => {
      const item = document.createElement('div');
      item.className = 'ds-switcher__item' + (ds.id === activeId ? ' ds-switcher__item--active' : '');
      item.innerHTML = `
        <button class="ds-switcher__select" type="button" data-id="${Utils.escapeHtml(ds.id)}" title="Switch to this dataset">
          <span class="ds-switcher__item-name">${Utils.escapeHtml(ds.name)}</span>
          <span class="ds-switcher__item-count">${trackCount(ds.id)}</span>
        </button>
        <button class="ds-switcher__edit" type="button" data-action="rename" data-id="${Utils.escapeHtml(ds.id)}" title="Rename dataset">✎</button>
        <button class="ds-switcher__delete" type="button" data-action="delete" data-id="${Utils.escapeHtml(ds.id)}" title="Delete dataset" ${datasets.length === 1 ? 'disabled' : ''}>×</button>
      `;
      list.appendChild(item);
    });
    menu.appendChild(list);

    // "+ New dataset" footer
    const footer = document.createElement('div');
    footer.className = 'ds-switcher__footer';
    footer.innerHTML = `<button class="ds-switcher__new" type="button" data-action="new" title="Create a new empty dataset">+ New Dataset</button>` +
      (typeof ImportExport !== 'undefined'
        ? `<button class="ds-switcher__clear" type="button" data-ie-action="clear-all" title="Delete all tracks from the active dataset">Clear all tracks</button>`
        : '');
    menu.appendChild(footer);

    // Position
    const rect = state.container.getBoundingClientRect();
    menu.style.position = 'fixed';
    menu.style.top = `${rect.bottom + 4}px`;
    menu.style.left = `${rect.left}px`;
    menu.style.minWidth = `${Math.max(240, rect.width)}px`;
    menu.style.zIndex = 600;

    document.body.appendChild(menu);
    state.menu = menu;
    state.open = true;

    menu.addEventListener('click', handleMenuClick);
  }

  function closeMenu() {
    if (state.menu) {
      state.menu.removeEventListener('click', handleMenuClick);
      state.menu.remove();
      state.menu = null;
    }
    state.open = false;
  }

  function handleMenuClick(e) {
    // Select dataset
    const select = e.target.closest('[data-id]:not([data-action])');
    if (select) {
      e.stopPropagation();
      const id = select.dataset.id;
      if (id !== Storage.getActiveDatasetId()) {
        Storage.setActiveDataset(id);
        // dataset:changed event handles re-render of other modules
      }
      closeMenu();
      return;
    }
    const actionBtn = e.target.closest('[data-action]');
    if (!actionBtn) return;
    e.stopPropagation();
    const action = actionBtn.dataset.action;
    const id = actionBtn.dataset.id;

    if (action === 'new') {
      const name = window.prompt('New dataset name:', 'New Dataset');
      if (!name) return;
      const ds = Storage.createDataset(name);
      Storage.setActiveDataset(ds.id);
      closeMenu();
    } else if (action === 'rename') {
      const ds = Storage.getDataset(id);
      if (!ds) return;
      const newName = window.prompt('Rename dataset:', ds.name);
      if (!newName || newName === ds.name) return;
      Storage.renameDataset(id, newName);
      closeMenu();
      render();
    } else if (action === 'delete') {
      const ds = Storage.getDataset(id);
      if (!ds) return;
      const ok = window.confirm(
        `Delete dataset "${ds.name}" and all its tracks?\nThis cannot be undone.`
      );
      if (!ok) return;
      Storage.deleteDataset(id);
      closeMenu();
      // dataset:changed fires automatically if we deleted the active one;
      // otherwise dispatch a tracks:changed to refresh counts
      window.dispatchEvent(new CustomEvent('tracks:changed'));
      render();
    }
  }

  function updateCounts() {
    // Re-render menu if open
    if (state.open) {
      closeMenu();
      openMenu();
    }
  }

  return { init };
})();

document.addEventListener('DOMContentLoaded', DatasetSwitcher.init);
