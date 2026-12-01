/**
 * Turn a Google Calendar description into text the cards can show.
 * The feed often stores a small HTML fragment. That HTML is untrusted, so
 * this returns plain runs instead of markup. An http(s) anchor keeps its
 * visible text and its href. Bare http(s) URLs, `www.` hosts, and domain
 * names in the text become links too. Anything else stays text.
 */

export interface DescriptionPart {
  /** Visible text. May include newlines. */
  text: string;
  /** Absolute http(s) URL. Present only on a link run. */
  href?: string;
  italic?: boolean;
  strong?: boolean;
}

interface Mark {
  href?: string;
  italic?: boolean;
  strong?: boolean;
  /** Inside an anchor whose href is not http(s). Do not autolink its text. */
  locked?: boolean;
}

interface Scratch {
  text: string;
  href?: string;
  italic?: boolean;
  strong?: boolean;
  locked?: boolean;
}

type LinkFrame = { mode: 'open' } | { mode: 'link'; href: string } | { mode: 'blocked' };

const SKIP_TAGS = new Set(['script', 'style', 'noscript', 'iframe', 'object', 'embed', 'template']);
const FILE_TLDS = new Set([
  'txt', 'pdf', 'jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx',
  'mp3', 'mp4', 'mov', 'zip', 'html', 'css', 'js', 'json', 'ics', 'csv', 'heic', 'xml', 'gz', 'rar',
]);
const WEB_TLDS = new Set([
  'com', 'org', 'net', 'edu', 'gov', 'mil', 'io', 'co', 'app', 'us', 'info', 'biz', 'me', 'ca', 'uk',
  'dev', 'site', 'online', 'health', 'care', 'clinic', 'xyz', 'tv', 'cc', 'ly', 'be', 'de', 'fr', 'au',
  'nz', 'eu', 'blog', 'page', 'link', 'live', 'studio', 'family', 'life', 'world', 'pro', 'store', 'shop',
]);
const NAMED_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

const URL_PATTERN_SOURCE =
  /(?<![\w@])(?:https?:\/\/[^\s<]+|www\.[^\s<]+)|(?<![\w@./])(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}\b(?:\/[^\s<]*)?/gi
    .source;

export function eventDescription(value: string): { text: string; parts: DescriptionPart[] } {
  const source = value.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const parts = normalize(expandLinks(parseHtml(source)));
  return { text: parts.map((part) => part.text).join(''), parts };
}

function parseHtml(html: string): Scratch[] {
  const parts: Scratch[] = [];
  const links: LinkFrame[] = [];
  let italic = 0;
  let strong = 0;
  let skipping: string | null = null;
  let i = 0;

  const current = (): Mark => {
    const frame = links[links.length - 1];
    const mark: Mark = {};
    if (frame?.mode === 'link') mark.href = frame.href;
    if (frame?.mode === 'blocked') mark.locked = true;
    if (italic > 0) mark.italic = true;
    if (strong > 0) mark.strong = true;
    return mark;
  };

  const push = (text: string) => {
    const decoded = decodeEntities(text);
    if (!decoded) return;
    parts.push({ text: decoded, ...current() });
  };

  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt < 0) {
      if (!skipping) push(html.slice(i));
      break;
    }
    if (lt > i && !skipping) push(html.slice(i, lt));
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      i = end < 0 ? html.length : end + 3;
      continue;
    }
    const gt = findTagEnd(html, lt);
    if (gt < 0) {
      if (!skipping) push(html.slice(lt));
      break;
    }
    const tag = readTag(html.slice(lt + 1, gt));
    i = gt + 1;
    if (!tag) continue;
    if (skipping) {
      if (tag.closing && tag.name === skipping) skipping = null;
      continue;
    }
    if (!tag.closing && SKIP_TAGS.has(tag.name)) {
      skipping = tag.name;
      continue;
    }
    if (tag.name === 'br' || tag.name === 'hr') {
      push('\n');
      continue;
    }
    if (tag.name === 'p' && tag.closing) {
      const match = /^\s*<p(?:\s[^>]*)?>/i.exec(html.slice(i));
      if (match) {
        push('\n\n');
        i += match[0].length;
      }
      continue;
    }
    if (tag.name === 'em' || tag.name === 'i') {
      italic = tag.closing ? Math.max(0, italic - 1) : italic + 1;
      continue;
    }
    if (tag.name === 'strong' || tag.name === 'b') {
      strong = tag.closing ? Math.max(0, strong - 1) : strong + 1;
      continue;
    }
    if (tag.name === 'a') {
      if (tag.closing) links.pop();
      else if (!tag.attrs.has('href')) links.push({ mode: 'open' });
      else {
        const href = safeHttpUrl(tag.attrs.get('href') ?? '');
        links.push(href ? { mode: 'link', href } : { mode: 'blocked' });
      }
    }
  }
  return parts;
}

function findTagEnd(html: string, start: number): number {
  let quote = '';
  for (let i = start + 1; i < html.length; i += 1) {
    const ch = html[i] ?? '';
    if (quote) {
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '>') return i;
  }
  return -1;
}

interface Tag {
  name: string;
  closing: boolean;
  attrs: Map<string, string>;
}

function readTag(source: string): Tag | null {
  let raw = source.trim();
  if (!raw || raw.startsWith('!') || raw.startsWith('?')) return null;
  let closing = false;
  if (raw.startsWith('/')) {
    closing = true;
    raw = raw.slice(1).trim();
  }
  const nameMatch = /^([a-zA-Z][a-zA-Z0-9:-]*)/.exec(raw);
  if (!nameMatch?.[1]) return null;
  const name = nameMatch[1].toLowerCase();
  const attrs = new Map<string, string>();
  if (!closing) {
    const attrRe = /([^\s"'=<>`/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    for (const match of raw.slice(nameMatch[1].length).matchAll(attrRe)) {
      const key = match[1]?.toLowerCase();
      if (!key || attrs.has(key)) continue;
      attrs.set(key, decodeEntities(match[2] ?? match[3] ?? match[4] ?? ''));
    }
  }
  return { name, closing, attrs };
}

function expandLinks(parts: Scratch[]): Scratch[] {
  const out: Scratch[] = [];
  for (const part of parts) {
    if (!part.text) continue;
    if (part.href || part.locked) {
      out.push(part);
      continue;
    }
    out.push(...linkify(part));
  }
  return out;
}

function linkify(part: Scratch): Scratch[] {
  const pattern = new RegExp(URL_PATTERN_SOURCE, 'gi');
  const out: Scratch[] = [];
  let cursor = 0;
  for (const match of part.text.matchAll(pattern)) {
    const start = match.index ?? 0;
    const raw = match[0];
    if (!raw || start < cursor) continue;
    const visible = splitTrailing(raw);
    if (!visible) continue;
    const href = safeHttpUrl(visible);
    if (!href) continue;
    if (start > cursor) out.push(scratch(part.text.slice(cursor, start), part));
    out.push(scratch(visible, part, href));
    cursor = start + visible.length;
  }
  if (cursor < part.text.length) out.push(scratch(part.text.slice(cursor), part));
  return out.filter((item) => item.text);
}

function scratch(text: string, from: Scratch, href?: string): Scratch {
  const next: Scratch = { text };
  if (href) next.href = href;
  else if (from.href) next.href = from.href;
  if (from.italic) next.italic = true;
  if (from.strong) next.strong = true;
  if (!href && from.locked) next.locked = true;
  return next;
}

function splitTrailing(raw: string): string {
  let url = raw;
  while (url.length > 0) {
    const last = url[url.length - 1] ?? '';
    if (last === '.' || last === ',' || last === ';' || last === ':' || last === '!' || last === '?' || last === '…') {
      url = url.slice(0, -1);
      continue;
    }
    if (last === ')' || last === ']' || last === '}') {
      const opener = last === ')' ? '(' : last === ']' ? '[' : '{';
      if (countChar(url, last) > countChar(url, opener)) {
        url = url.slice(0, -1);
        continue;
      }
    }
    if ((last === '"' || last === "'") && countChar(url, last) % 2 === 1) {
      url = url.slice(0, -1);
      continue;
    }
    break;
  }
  return url;
}

function countChar(value: string, ch: string): number {
  let count = 0;
  for (const item of value) if (item === ch) count += 1;
  return count;
}

/** Accept an http(s) URL, or a www/domain host that can be opened as https. */
function safeHttpUrl(raw: string): string | null {
  let candidate = raw.trim();
  if (!candidate || /[\u0000-\u0020"'<>\\]/.test(candidate)) return null;
  const schemeMatch = /^([a-z][a-z0-9+.-]*):/i.exec(candidate);
  if (schemeMatch?.[1]) {
    const scheme = schemeMatch[1].toLowerCase();
    if (scheme !== 'http' && scheme !== 'https') return null;
    candidate = `${scheme}${candidate.slice(schemeMatch[1].length)}`;
    if (!/^https?:\/\//.test(candidate)) return null;
  } else if (!acceptableBareHost(candidate)) {
    return null;
  } else {
    candidate = `https://${candidate}`;
  }
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!url.hostname || !url.hostname.includes('.') || url.hostname.includes('..')) return null;
  } catch {
    return null;
  }
  return candidate;
}

function acceptableBareHost(value: string): boolean {
  const host = value.split(/[/?#]/)[0] ?? '';
  if (!/^(?:www\.)?(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/i.test(host)) return false;
  const labels = host.toLowerCase().split('.');
  const tld = labels[labels.length - 1] ?? '';
  if (FILE_TLDS.has(tld)) return false;
  if (host.toLowerCase().startsWith('www.')) return true;
  if (WEB_TLDS.has(tld)) return true;
  return labels.length >= 3;
}

function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, body: string) => {
    if (body[0] === '#') {
      const hex = body[1] === 'x' || body[1] === 'X';
      const code = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
      if (!Number.isInteger(code) || code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return entity;
      if ((code <= 0x1f && code !== 0x09 && code !== 0x0a && code !== 0x0d) || code === 0x7f) return '';
      if (code === 0x00a0) return ' ';
      return String.fromCodePoint(code);
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? entity;
  });
}

function normalize(parts: Scratch[]): DescriptionPart[] {
  const chars: Array<{ ch: string; mark: Mark }> = [];
  for (const part of parts) {
    const mark: Mark = {};
    if (part.href) mark.href = part.href;
    if (part.italic) mark.italic = true;
    if (part.strong) mark.strong = true;
    for (const ch of part.text) chars.push({ ch, mark });
  }
  const spaced = stripSpacesBeforeNewline(chars);
  const collapsed = collapseNewlines(spaced);
  while (collapsed.length > 0 && isTrimChar(collapsed[0]?.ch ?? '')) collapsed.shift();
  while (collapsed.length > 0 && isTrimChar(collapsed[collapsed.length - 1]?.ch ?? '')) collapsed.pop();

  const out: DescriptionPart[] = [];
  for (const item of collapsed) {
    const last = out[out.length - 1];
    if (last && sameMark(last, item.mark)) last.text += item.ch;
    else out.push(toPart(item.ch, item.mark));
  }
  return out;
}

function stripSpacesBeforeNewline(chars: Array<{ ch: string; mark: Mark }>): Array<{ ch: string; mark: Mark }> {
  const out: Array<{ ch: string; mark: Mark }> = [];
  for (let i = 0; i < chars.length; i += 1) {
    const item = chars[i];
    if (!item) continue;
    if (item.ch === ' ' || item.ch === '\t') {
      let j = i;
      while (j < chars.length && (chars[j]?.ch === ' ' || chars[j]?.ch === '\t')) j += 1;
      if (chars[j]?.ch === '\n') {
        i = j - 1;
        continue;
      }
    }
    out.push(item);
  }
  return out;
}

function collapseNewlines(chars: Array<{ ch: string; mark: Mark }>): Array<{ ch: string; mark: Mark }> {
  const out: Array<{ ch: string; mark: Mark }> = [];
  let newlines = 0;
  for (const item of chars) {
    if (item.ch === '\n') {
      newlines += 1;
      if (newlines <= 2) out.push(item);
      continue;
    }
    newlines = 0;
    out.push(item);
  }
  return out;
}

function isTrimChar(ch: string): boolean {
  return ch.length > 0 && ch.trim() === '';
}

function sameMark(part: DescriptionPart, mark: Mark): boolean {
  return part.href === mark.href && part.italic === mark.italic && part.strong === mark.strong;
}

function toPart(text: string, mark: Mark): DescriptionPart {
  const part: DescriptionPart = { text };
  if (mark.href) part.href = mark.href;
  if (mark.italic) part.italic = true;
  if (mark.strong) part.strong = true;
  return part;
}
