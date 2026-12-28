import { insideOf, treeOf } from './nodes.ts';
import type { Tree } from './nodes.ts';
import type { Offer } from './offers.ts';
import { OWN_PROTO, escaped, inQuotes } from './problems.ts';

interface Written { from: number; to: number; insert: string; /** Where the cursor stands afterwards. */ cursor: number }
const PLAIN_NAME = /^[\p{ID_Start}$_][\p{ID_Continue}$]*$/u;
/** The name behind an ID, for people. It can't end the comment. */
const comment = (name: string): string => `/* ${name.replaceAll('*/', '* /').replace(/\s+/g, ' ')} */`;

/** How a chosen name goes into the code: as itself or as its ID, with quotes where they are missing. `from` and `to`: what was written of it so far. */
export function writeOffer(code: string, from: number, to: number, offer: Offer, withIds: boolean, tree: Tree = treeOf(code)): Written {
  const isId = withIds && offer.id !== undefined;
  const name = isId ? offer.id ?? '' : offer.label;
  const put = (start: number, end: number, insert: string, cursor = insert.length): Written => ({ from: start, to: end, insert, cursor: start + cursor });
  const node = tree.resolveInner(from, 1);
  const text = [node, tree.resolveInner(from, -1), node.parent].find((one) => one !== null && /^(Template)?String$/.test(one.name) && one.from < from) ?? null;
  if (text) {
    const inside = insideOf(code, text);
    // An unfinished text would take the rest of the line along.
    const end = inside.isClosed ? inside.to : to;
    if (!isId) return put(inside.from, end, escaped(name, inside.quote));
    const old = inside.isClosed ? /^ ?\/\*[^*]*\*\//.exec(code.slice(text.to, text.to + 400))?.[0].length ?? 0 : 0;
    return put(inside.from, (inside.isClosed ? text.to : end) + old, `${name}${inside.quote} ${comment(offer.label)}`);
  }
  if (offer.writes === 'plain') return put(from, to, name);
  if (offer.writes === 'key') return put(from, to, isId ? `${name} ${comment(offer.label)}` : name === '__proto__' ? OWN_PROTO : PLAIN_NAME.test(name) ? name : inQuotes(name, '\''));
  return put(from, to, isId ? `${inQuotes(name, '\'')} ${comment(offer.label)}` : inQuotes(name, '\''));
}
