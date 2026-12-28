import type { Expression } from '@sharetable/shared';

/** What stands in a value field: text, and pills that stand for a value from the automation. */
export type Piece = string | Expression;
export const isPill = (piece: Piece): piece is Expression => typeof piece !== 'string';

/** Text beside each other is one piece, and there is no empty one. */
export function joined(pieces: readonly Piece[]): Piece[] {
  const out: Piece[] = [];
  for (const piece of pieces) {
    const last = out.at(-1);
    if (piece === '') continue;
    if (typeof piece === 'string' && typeof last === 'string') out[out.length - 1] = last + piece; else out.push(piece);
  }
  return out;
}
export function piecesOf(expression: Expression | null | undefined): Piece[] {
  if (!expression) return [];
  if (expression.k === 'text') return joined(expression.parts.flatMap(piecesOf));
  if (expression.k !== 'value') return [expression];
  const { value } = expression;
  return joined([value === null ? '' : Array.isArray(value) ? value.join(', ') : String(value)]);
}
/** A pill alone keeps its kind: a number stays a number, a list a list. Together with text everything becomes text. null: nothing is there. */
export function expressionFrom(pieces: readonly Piece[], wanted: 'text' | 'number' | 'value' = 'text'): Expression | null {
  const all = joined(pieces);
  // Blanks around a pill are only wanted in a text, and there they would make a text of everything.
  const solid = wanted === 'text' ? all : all.filter((piece) => isPill(piece) || piece.trim() !== '');
  const [only] = solid;
  if (only === undefined) return null;
  if (solid.length === 1) return isPill(only) ? only : { k: 'value', value: wanted === 'number' ? numberIn(only) : only };
  return { k: 'text', parts: all.map((piece): Expression => (isPill(piece) ? piece : { k: 'value', value: piece })) };
}
/** Only what every country writes like this. The server reads the rest as it does when somebody types it into a cell. */
const numberIn = (text: string): string | number => (/^-?\d{1,15}(\.\d{1,15})?$/.test(text.trim()) ? Number(text) : text);
