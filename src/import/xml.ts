import { ImportError } from './errors';

/**
 * A small XML reader for library exports. It has no dependencies and no DOM, so it also runs in a
 * worker. It reads elements and attributes; text content is not needed by any supported format.
 */
export interface XmlElement {
  name: string;
  attrs: Record<string, string>;
  children: XmlElement[];
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function decodeEntities(text: string): string {
  if (!text.includes('&')) return text;
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[body.toLowerCase()] ?? whole;
  });
}

const ATTR = /([^\s=/]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

function parseTag(body: string): { name: string; attrs: Record<string, string> } {
  const nameEnd = body.search(/[\s/]/);
  const name = nameEnd === -1 ? body : body.slice(0, nameEnd);
  const attrs: Record<string, string> = {};
  if (nameEnd !== -1) {
    ATTR.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = ATTR.exec(body.slice(nameEnd))) !== null) {
      attrs[m[1] as string] = decodeEntities(m[2] ?? m[3] ?? '');
    }
  }
  return { name, attrs };
}

/** Find the end of a tag, skipping over ">" inside quoted attribute values. */
function tagEnd(xml: string, from: number): number {
  let quote = '';
  for (let i = from; i < xml.length; i++) {
    const ch = xml[i] as string;
    if (quote) {
      if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}

export function parseXml(xml: string): XmlElement {
  const root: XmlElement = { name: '#document', attrs: {}, children: [] };
  const stack: XmlElement[] = [root];
  let pos = 0;
  for (;;) {
    const open = xml.indexOf('<', pos);
    if (open === -1) break;
    if (xml.startsWith('<!--', open)) {
      const end = xml.indexOf('-->', open + 4);
      if (end === -1) throw new ImportError('The XML is cut off inside a comment.');
      pos = end + 3;
      continue;
    }
    if (xml.startsWith('<![CDATA[', open)) {
      const end = xml.indexOf(']]>', open + 9);
      if (end === -1) throw new ImportError('The XML is cut off inside a CDATA block.');
      pos = end + 3;
      continue;
    }
    const close = tagEnd(xml, open + 1);
    if (close === -1) throw new ImportError('The XML is cut off in the middle of a tag.');
    const body = xml.slice(open + 1, close);
    pos = close + 1;
    if (body[0] === '?' || body[0] === '!') continue;
    const top = stack[stack.length - 1] as XmlElement;
    if (body[0] === '/') {
      const name = body.slice(1).trim();
      if (stack.length === 1 || top.name !== name) {
        throw new ImportError(`The XML is damaged: </${name}> does not close <${top.name}>.`);
      }
      stack.pop();
      continue;
    }
    const selfClosing = body.endsWith('/');
    const { name, attrs } = parseTag(selfClosing ? body.slice(0, -1) : body);
    if (!/^[A-Za-z_][\w.:-]*$/.test(name)) throw new ImportError('The XML is damaged: unreadable tag name.');
    const element: XmlElement = { name, attrs, children: [] };
    top.children.push(element);
    if (!selfClosing) stack.push(element);
  }
  if (stack.length > 1) {
    throw new ImportError(`The XML is cut off: <${(stack[stack.length - 1] as XmlElement).name}> is never closed.`);
  }
  const first = root.children[0];
  if (!first) throw new ImportError('The file contains no XML elements.');
  return first;
}

export function child(element: XmlElement, name: string): XmlElement | undefined {
  return element.children.find((c) => c.name === name);
}

export function children(element: XmlElement, name: string): XmlElement[] {
  return element.children.filter((c) => c.name === name);
}
