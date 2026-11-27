/**
 * Single source of truth voor de Camelot key tag rendering.
 * Geeft consistente kleur en stijl door de hele app.
 *
 * Module: RenderKey
 */

const RenderKey = (() => {
  'use strict';

  /**
   * Genereer HTML voor een Camelot key tag.
   *
   * @param {string|null} keyStr - Camelot string ("8A") of null
   * @param {object} [opts]
   * @param {string} [opts.className] - extra class voor de span (e.g. "card__key")
   * @param {string} [opts.unknownClassName] - class voor de unknown variant
   * @param {string} [opts.unknownLabel] - text when key is missing, default "-"
   * @returns {string} HTML string
   */
  function tag(keyStr, opts = {}) {
    const baseClass = opts.className || 'key-tag';
    const unknownClass = opts.unknownClassName || `${baseClass} ${baseClass}--unknown`;
    const unknownLabel = opts.unknownLabel || '-';

    const parsed = typeof CamelotMatcher !== 'undefined'
      ? CamelotMatcher.parseKey(keyStr)
      : null;

    if (!parsed) {
      return `<span class="${unknownClass}">${Utils.escapeHtml(unknownLabel)}</span>`;
    }

    const colorVar = `var(--key-${parsed.number})`;
    const isMinor = parsed.letter === 'A';

    // A keys = minor = outline (transparent bg, colored border+text)
    // B keys = major = filled (colored bg, dark text)
    const style = isMinor
      ? `color: ${colorVar}; border-color: ${colorVar}; background: transparent;`
      : `background: ${colorVar}; color: var(--color-bg); border-color: ${colorVar};`;

    return `<span class="${baseClass}" style="${style}">${Utils.escapeHtml(keyStr)}</span>`;
  }

  return { tag };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = RenderKey;
}
