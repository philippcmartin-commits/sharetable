import { FUNCTIONS } from '@sharetable/shared';
import type { Expression } from '@sharetable/shared';
import type { Piece } from './pieces.ts';

/** How pills are copied from one field to another. Other programs get the text. */
export const CARRIED = 'application/x-sharetable-values';
const KINDS = new Set(['value', 'ref', 'item', 'text', 'call']);
const KNOWN: ReadonlySet<unknown> = new Set(FUNCTIONS);
const isStrings = (value: unknown): boolean => Array.isArray(value) && value.every((one) => typeof one === 'string');
function isExpression(value: unknown, depth = 0): value is Expression {
  if (typeof value !== 'object' || value === null || depth > 20) return false;
  const one = value as Record<string, unknown>;
  if (typeof one['k'] !== 'string' || !KINDS.has(one['k'])) return false;
  const all = (list: unknown): boolean => Array.isArray(list) && list.every((inside) => isExpression(inside, depth + 1));
  switch (one['k']) {
    case 'ref': return typeof one['from'] === 'string' && isStrings(one['path']);
    case 'item': return typeof one['loop'] === 'string' && isStrings(one['path']);
    case 'text': return all(one['parts']);
    case 'call': return KNOWN.has(one['fn']) && all(one['args']);
    default: return one['value'] === null || ['string', 'number', 'boolean'].includes(typeof one['value']) || isStrings(one['value']);
  }
}
/** Any page can put something on the clipboard, so its form is checked. null: it is not from here. */
export function carriedPieces(text: string): Piece[] | null {
  if (!text) return null;
  try {
    const all: unknown = JSON.parse(text);
    return Array.isArray(all) && all.every((one) => typeof one === 'string' || isExpression(one)) ? all as Piece[] : null;
  } catch { return null; }
}
