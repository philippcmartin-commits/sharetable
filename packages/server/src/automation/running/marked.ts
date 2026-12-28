import { blocksOf } from '@sharetable/shared';
import type { Block, Expression, Inline } from '@sharetable/shared';
import { StepFailure } from './failures.ts';
import { evaluate } from './values.ts';
import type { Scope } from './values.ts';

/** Enough for any letter. */
const MAX_LENGTH = 200_000;
/** A piece of a text: typed by the person who built the step, or a value. Marks only count in what was typed. */
type Piece = { typed: string } | { value: string; from: Expression };
/** In order. Texts inside a text are taken apart too, so what was typed in them still counts as typed. */
export function piecesOf(expression: Expression, scope: Scope): Piece[] {
  if (expression.k === 'text') return expression.parts.flatMap((part) => piecesOf(part, scope));
  if (expression.k === 'value') return [{ typed: String(evaluate({ k: 'text', parts: [expression] }, scope)) }];
  return [{ value: String(evaluate({ k: 'text', parts: [expression] }, scope)), from: expression }];
}
export const written = (pieces: readonly Piece[]): string => pieces.map((one) => ('typed' in one ? one.typed : one.value)).join('');

/** Signs that no keyboard has. They stand for a value while the marks are read, so that nothing in a value can be one. */
const [OPEN, WHOLE, CLOSE] = ['\uE000', '\uE001', '\uE002'];
const PLACES = /[\uE000-\uE002]/g;
const PLACE = /[\uE000\uE001](\d+)\uE002/g;
/** A value that is a whole address needs a beginning that the marks know as one. */
const BEFORE_WHOLE = 'https://';

/** The text with its marks. Values are put in after the marks were read. `ownAddress`: a value that leads to this installation becomes a link. */
export function markedBlocks(pieces: readonly Piece[], ownAddress: string): Block[] {
  const values = pieces.map((one) => ('value' in one ? one.value : ''));
  if (pieces.reduce((sum, one) => sum + ('value' in one ? one.value : one.typed).length, 0) > MAX_LENGTH) throw new StepFailure(`The text has more than ${MAX_LENGTH.toLocaleString('en')} characters. Use fewer values.`);
  const text = pieces.map((one, index) => {
    if ('typed' in one) return one.typed.replace(PLACES, '');
    const before = pieces[index - 1];
    const isTarget = before && 'typed' in before && before.typed.endsWith('](') && webAddress(one.value) !== null;
    return isTarget ? `${BEFORE_WHOLE}${WHOLE}${index}${CLOSE}` : `${OPEN}${index}${CLOSE}`;
  }).join('');
  const isOwn = (value: string): boolean => webAddress(value) !== null && new URL(value).origin === new URL(ownAddress).origin;
  const fill = (part: string): string => part.replace(PLACE, (_, index: string) => values[Number(index)] ?? '');
  /** Texts and links to records in between. */
  const plain = (part: string): Inline[] => part.split(/(\uE000\d+\uE002)/).flatMap((one): Inline[] => {
    const value = fill(one);
    return value === '' ? [] : one.startsWith(OPEN ?? '') && isOwn(value) ? [{ as: 'link', address: value, text: value }] : [value];
  });
  const inline = (parts: readonly Inline[]): Inline[] => joined(parts.flatMap((part): Inline[] => {
    if (typeof part === 'string') return plain(part);
    switch (part.as) {
      case 'code': return [{ as: 'code', text: fill(part.text) }];
      case 'person': return [`@[${part.id}]`];
      case 'link': {
        const address = targetOf(part.address, values);
        const shown = part.address === part.text && address ? address : fill(part.text.replaceAll(`${BEFORE_WHOLE}${WHOLE}`, WHOLE ?? ''));
        return [address ? { as: 'link', address, text: shown } : shown];
      }
      default: return [{ as: part.as, inside: inline(part.inside) }];
    }
  }));
  return blocksOf(text).map((block): Block => {
    switch (block.as) {
      case 'code': return { as: 'code', text: fill(block.text) };
      case 'list': return { ...block, items: block.items.map((item) => ({ ...item, inside: inline(item.inside) })) };
      default: return { ...block, inside: inline(block.inside) };
    }
  });
}
/** Inside an address a value is one part of it: it can't add another part, or lead to another place. null: that makes no address. */
function targetOf(address: string, values: readonly string[]): string | null {
  const isMail = /^mailto:/i.test(address);
  const whole = new RegExp(`^${BEFORE_WHOLE}${WHOLE}(\\d+)${CLOSE}`).exec(address);
  const start = whole ? webAddress(values[Number(whole[1])] ?? '') ?? '' : '';
  const rest = address.slice(whole?.[0].length ?? 0).replace(PLACE, (_, index: string) => { const part = encodeURIComponent((values[Number(index)] ?? '').toWellFormed()); return isMail ? part.replaceAll('%40', '@') : part; });
  const all = start + rest;
  return isMail ? all : webAddress(all);
}
function webAddress(text: string): string | null {
  if (!/^https?:\/\/\S+$/i.test(text) || !URL.canParse(text)) return null;
  const url = new URL(text);
  return url.username || url.password ? null : url.href;
}
/** Texts next to each other become one. */
function joined(parts: readonly Inline[]): Inline[] {
  const all: Inline[] = [];
  for (const part of parts) {
    const last = all.at(-1);
    if (typeof part === 'string' && typeof last === 'string') all[all.length - 1] = last + part; else all.push(part);
  }
  return all;
}
