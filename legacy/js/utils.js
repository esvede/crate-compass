/**
 * Shared utilities
 * Module: Utils
 */

const Utils = (() => {
  'use strict';

  /**
   * Escape HTML special chars for safe inline insertion.
   */
  function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  /**
   * Debounce: execute fn after wait ms of no calls.
   * Use for input handlers.
   */
  function debounce(fn, wait = 200) {
    let timer = null;
    return function debounced(...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), wait);
    };
  }

  /**
   * Format a duration in seconds to "mm:ss".
   */
  function formatDuration(seconds) {
    if (seconds == null || isNaN(seconds)) return '';
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  return { escapeHtml, debounce, formatDuration };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = Utils;
}
