import { inflateSync } from 'node:zlib';

/**
 * The text a PDF actually draws on the page, in drawing order.
 *
 * There is no PDF library in this project and there is not going to be one for a test, but the
 * file Chromium writes is simple enough to read without one: every object stream is Flate
 * compressed, the glyphs are written as hex strings, and each embedded font carries a ToUnicode
 * map from glyph id back to the character. So: inflate everything, build one glyph table from the
 * ToUnicode maps, then decode every text-showing operator in the content streams. Good enough to
 * answer the only question a print test should ask: is the set list really on the paper?
 */

function inflatedStreams(pdf: Buffer): string[] {
  const raw = pdf.toString('latin1');
  const out: string[] = [];
  let index = 0;
  for (;;) {
    const start = raw.indexOf('stream', index);
    if (start < 0) break;
    // "stream" is followed by CRLF or LF.
    const begin = raw[start + 6] === '\r' ? start + 8 : start + 7;
    const end = raw.indexOf('endstream', begin);
    if (end < 0) break;
    index = end + 9;
    try {
      out.push(inflateSync(pdf.subarray(begin, end)).toString('latin1'));
    } catch {
      // Not a Flate stream (an embedded font table, for example): nothing to read here.
    }
  }
  return out;
}

function glyphTable(streams: readonly string[]): Map<number, string> {
  const table = new Map<number, string>();
  for (const stream of streams) {
    if (!stream.includes('beginbfchar') && !stream.includes('beginbfrange')) continue;
    for (const [, body] of stream.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
      for (const [, from, to] of (body as string).matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
        table.set(parseInt(from as string, 16), String.fromCodePoint(parseInt(to as string, 16)));
      }
    }
    for (const [, body] of stream.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
      for (const [, first, last, start] of (body as string).matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
        const begin = parseInt(first as string, 16);
        const end = parseInt(last as string, 16);
        const base = parseInt(start as string, 16);
        if (end < begin || end - begin > 0xffff) continue;
        for (let i = begin; i <= end; i++) table.set(i, String.fromCodePoint(base + (i - begin)));
      }
    }
  }
  return table;
}

function decodeHex(hex: string, table: ReadonlyMap<number, string>): string {
  let text = '';
  for (let i = 0; i + 3 < hex.length + 1; i += 4) {
    const code = parseInt(hex.slice(i, i + 4), 16);
    if (Number.isNaN(code)) continue;
    text += table.get(code) ?? '';
  }
  return text;
}

export function pdfText(pdf: Buffer): string {
  const streams = inflatedStreams(pdf);
  const table = glyphTable(streams);
  let text = '';
  for (const stream of streams) {
    if (!stream.includes(' Tf')) continue;
    for (const [, hex] of stream.matchAll(/<([0-9a-fA-F]+)>\s*Tj/g)) text += decodeHex(hex as string, table);
  }
  return text;
}
