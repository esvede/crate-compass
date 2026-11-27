/**
 * Camelot Wheel matching logic
 * Pure functions: no DOM, easy to test and reuse
 */

const CamelotMatcher = (() => {
  'use strict';

  /**
   * Parse Camelot key string like "8A" into { number, letter }
   */
  function parseKey(keyStr) {
    if (!keyStr || typeof keyStr !== 'string') return null;
    const match = keyStr.trim().match(/^(\d{1,2})([AB])$/i);
    if (!match) return null;
    const number = parseInt(match[1], 10);
    const letter = match[2].toUpperCase();
    if (number < 1 || number > 12) return null;
    return { number, letter };
  }

  /**
   * Format { number, letter } back to "8A" string
   */
  function formatKey({ number, letter }) {
    return `${number}${letter}`;
  }

  /**
   * Modular arithmetic helper: Camelot wheel wraps 12 → 1
   */
  function wheelAdd(number, offset) {
    return ((number - 1 + offset + 12) % 12) + 1;
  }

  function flipLetter(letter) {
    return letter === 'A' ? 'B' : 'A';
  }

  /**
   * Determine the relationship type between two Camelot keys.
   * Returns the relationship key or null if no harmonic relationship.
   * Priority: highest harmonic compatibility first.
   */
  function getRelationship(fromKeyStr, toKeyStr) {
    const from = parseKey(fromKeyStr);
    const to = parseKey(toKeyStr);
    if (!from || !to) return null;
    if (from.number === to.number && from.letter === to.letter) return 'perfectMix';

    const sameNumber = from.number === to.number;
    const sameLetter = from.letter === to.letter;

    // Same letter relationships (most common harmonic moves)
    if (sameLetter) {
      if (wheelAdd(from.number, -1) === to.number) return 'minusOne';
      if (wheelAdd(from.number, 1) === to.number) return 'plusOne';
      if (wheelAdd(from.number, 2) === to.number) return 'energyBoost';
      if (wheelAdd(from.number, 7) === to.number) return 'jawsMix';
    }

    // Scale-change relationships (flip letter)
    if (!sameLetter) {
      if (sameNumber) return 'scaleChange';
      if (wheelAdd(from.number, 1) === to.number) return 'diagonalMix';
      if (wheelAdd(from.number, 3) === to.number) return 'moodShifter';
    }

    return null;
  }

  /**
   * Check if two BPMs are within a tolerance range.
   * Also considers half/double time matching.
   */
  function bpmCompatible(bpm1, bpm2, tolerance = 6) {
    if (!bpm1 || !bpm2) return false;
    if (tolerance >= 21) return true;
    if (Math.abs(bpm1 - bpm2) <= tolerance) return true;
    if (Math.abs(bpm1 * 2 - bpm2) <= tolerance) return true;
    if (Math.abs(bpm1 - bpm2 * 2) <= tolerance) return true;
    return false;
  }

  /**
   * Find all tracks that mix harmonically with a source track.
   * Returns array of { trackId, relationship, bpmMatch }
   */
  function findMatches(sourceTrack, allTracks, options = {}) {
    const tolerance = options.bpmTolerance ?? 6;
    if (!sourceTrack.key) return [];

    const matches = [];
    for (const track of allTracks) {
      if (track.id === sourceTrack.id) continue;
      if (!track.key) continue;

      const relationship = getRelationship(sourceTrack.key, track.key);
      if (!relationship) continue;

      const bpmMatch = bpmCompatible(sourceTrack.bpm, track.bpm, tolerance);

      matches.push({
        trackId: track.id,
        relationship,
        bpmMatch,
        keyMatch: true
      });
    }

    return matches;
  }

  // Public API
  return {
    parseKey,
    formatKey,
    getRelationship,
    bpmCompatible,
    findMatches
  };
})();

// Export for module use, fallback to global
if (typeof module !== 'undefined' && module.exports) {
  module.exports = CamelotMatcher;
}
