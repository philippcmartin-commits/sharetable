/**
 * The marks that formatted text may have: headings, lists, tick lists, quotes, code, bold, italic, struck, links. What isn't one of them is
 * text. The result is a tree and never HTML, so nothing in a text can become a part of the page.
 */
export type Inline = string | { as: 'bold' | 'italic' | 'struck'; inside: Inline[] } | { as: 'code'; text: string } | { as: 'link'; address: string; text: string } | { as: 'person'; id: string };
export type Block =
  | { as: 'text'; inside: Inline[] } | { as: 'heading'; level: 1 | 2 | 3; inside: Inline[] } | { as: 'quote'; inside: Inline[] } | { as: 'code'; text: string }
  | { as: 'list'; ordered: boolean; items: { inside: Inline[]; /** null: not a tick list. */ done: boolean | null; /** Line of the text, so a tick can be set. */ line: number }[] };

const PAIRS: readonly (readonly [string, 'bold' | 'italic' | 'struck'])[] = [['**', 'bold'], ['__', 'bold'], ['~~', 'struck'], ['*', 'italic'], ['_', 'italic']];
const MOST_DEPTH = 6;
const isLetter = (sign: string | undefined): boolean => sign !== undefined && /[\p{L}\p{N}]/u.test(sign);
/** Only addresses that can't run anything. */
const safe = (address: string): string | null => (/^(https?:\/\/|mailto:)[^\s]+$/i.test(address) ? address : null);
/** Whether an address stays below another one, on the same server. Compared as the browser reads them, so "/a/../b" is "/b". */
export function isBelow(address: string, above: string): boolean {
  try {
    const [one, base] = [new URL(address), new URL(above)];
    return one.origin === base.origin && !one.username && !one.password && (one.pathname === base.pathname || one.pathname.startsWith(`${base.pathname.replace(/\/$/, '')}/`));
  } catch { return false; }
}
/** Where a pair that opens before `from` closes. -1: nowhere, then its signs are text. */
function closing(text: string, mark: string, from: number): number {
  for (let at = text.indexOf(mark, from + 1); at !== -1; at = text.indexOf(mark, at + 1)) {
    if (/\s/.test(text[at - 1] ?? ' ')) continue;
    // "**" is not the end of "*", and "a_b_c" is a name.
    if (mark.length === 1 && (text[at + 1] === mark || text[at - 1] === mark)) continue;
    if (mark[0] === '_' && isLetter(text[at + mark.length])) continue;
    return at;
  }
  return -1;
}
export function inlineOf(text: string, depth = 0): Inline[] {
  const found: Inline[] = [];
  /** Marks that don't close any more. Looking for each of them again and again would take long in a text full of stars. */
  const lonely = new Set<string>();
  let [plain, at] = ['', 0];
  const put = (one: Inline, end: number): void => { if (plain) found.push(plain); plain = ''; found.push(one); at = end; };
  while (at < text.length) {
    const sign = text[at] ?? '';
    const before = text[at - 1];
    if (sign === '`') {
      const end = lonely.has('`') ? -1 : text.indexOf('`', at + 1);
      if (end > at + 1) { put({ as: 'code', text: text.slice(at + 1, end) }, end + 1); continue; }
      if (end === -1) lonely.add('`');
    } else if (sign === '@') {
      const person = /^@\[(usr[A-Za-z0-9]{14})\]/.exec(text.slice(at, at + 24));
      if (person?.[1]) { put({ as: 'person', id: person[1] }, at + person[0].length); continue; }
    } else if (sign === '[') {
      const link = /^\[([^[\]\n]{1,500})\]\(([^()\s]{1,2000})\)/.exec(text.slice(at, at + 2600));
      const address = link && safe(link[2] ?? '');
      if (link && address) { put({ as: 'link', address, text: link[1] ?? '' }, at + link[0].length); continue; }
    } else if (sign === 'h' && !isLetter(before)) {
      const bare = /^https?:\/\/[^\s<>"'`]{1,2000}/.exec(text.slice(at, at + 2010))?.[0].replace(/[.,;:!?)\]}*_~]+$/, '');
      if (bare && safe(bare)) { put({ as: 'link', address: bare, text: bare }, at + bare.length); continue; }
    } else if (depth < MOST_DEPTH) {
      const pair = PAIRS.find(([mark]) => text.startsWith(mark, at));
      if (pair && !lonely.has(pair[0]) && !/\s/.test(text[at + pair[0].length] ?? ' ') && !(sign === '_' && isLetter(before))) {
        const [mark, as] = pair;
        const end = closing(text, mark, at + mark.length);
        if (end !== -1) { put({ as, inside: inlineOf(text.slice(at + mark.length, end), depth + 1) }, end + mark.length); continue; }
        lonely.add(mark);
      }
      if (pair) { plain += pair[0]; at += pair[0].length; continue; }
    }
    plain += sign; at += 1;
  }
  if (plain) found.push(plain);
  return found;
}
const ITEM = /^\s{0,6}(?:([-*+])|\d{1,9}[.)])\s+(?:\[([ xX])\]\s+)?(.*)$/;
export function blocksOf(text: string): Block[] {
  const lines = text.split(/\r?\n/);
  const blocks: Block[] = [];
  let open: string[] = [];
  const close = (): void => { if (open.length > 0) blocks.push({ as: 'text', inside: inlineOf(open.join('\n')) }); open = []; };
  for (let at = 0; at < lines.length; at += 1) {
    const line = lines[at] ?? '';
    if (line.startsWith('```')) {
      const end = lines.findIndex((one, index) => index > at && one.startsWith('```'));
      if (end !== -1) { close(); blocks.push({ as: 'code', text: lines.slice(at + 1, end).join('\n') }); at = end; continue; }
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    const item = ITEM.exec(line);
    const last = blocks.at(-1);
    if (line.trim() === '') close();
    else if (heading) { close(); blocks.push({ as: 'heading', level: (heading[1] ?? '#').length as 1 | 2 | 3, inside: inlineOf(heading[2] ?? '') }); } else if (/^>\s?/.test(line)) {
      close();
      const inside = inlineOf(line.replace(/^>\s?/, ''));
      if (last?.as === 'quote' && /^>/.test(lines[at - 1] ?? '')) last.inside.push('\n', ...inside); else blocks.push({ as: 'quote', inside });
    } else if (item) {
      close();
      const [ordered, one] = [item[1] === undefined, { inside: inlineOf(item[3] ?? ''), done: item[2] === undefined ? null : item[2] !== ' ', line: at }];
      if (last?.as === 'list' && last.ordered === ordered && ITEM.test(lines[at - 1] ?? '')) last.items.push(one); else blocks.push({ as: 'list', ordered, items: [one] });
    } else open.push(line);
  }
  close();
  return blocks;
}
/** The text with one line ticked or not. */
export const ticked = (text: string, line: number, done: boolean): string =>
  text.split('\n').map((one, at) => (at === line ? one.replace(/\[[ xX]\]/, done ? '[x]' : '[ ]') : one)).join('\n');
