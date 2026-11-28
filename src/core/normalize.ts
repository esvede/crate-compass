/** Fold accents and case so "Café" and "cafe" compare equal. Used to spot the same track or name twice. */
export function normText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
