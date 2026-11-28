// Measures the text colours that carry meaning against the page background in both themes.
// Run: node scripts/contrast.mjs. Exits non-zero when anything falls under WCAG AA (4.5:1).
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/ui/styles.css', import.meta.url), 'utf8');

function tokens(block) {
  const out = {};
  for (const [, name, value] of block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6})\s*;/gi)) out[name] = value;
  return out;
}

const root = tokens(css.slice(css.indexOf(':root {'), css.indexOf('/* The light tokens')));
const light = { ...root, ...tokens(css.slice(css.indexOf(":root[data-theme='light']"), css.indexOf(":root[data-theme='dark']"))) };

const channel = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const CARRIERS = ['kind-same', 'kind-up', 'kind-boost', 'kind-relative', 'kind-down', 'accent', 'ink', 'ink-2', 'ink-3', 'warning'];
let worst = Infinity;
let failed = 0;
for (const [name, theme] of [['dark', root], ['light', light]]) {
  for (const token of CARRIERS) {
    const colour = theme[token];
    if (!colour) continue;
    const value = ratio(colour, theme.bg);
    worst = Math.min(worst, value);
    const ok = value >= 4.5;
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name.padEnd(5)} --${token.padEnd(14)} ${colour} on ${theme.bg}: ${value.toFixed(2)}:1`);
  }
}
console.log(`lowest ${worst.toFixed(2)}:1`);
process.exit(failed > 0 ? 1 : 0);
