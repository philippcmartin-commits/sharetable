import type { Field } from '../model/fields.ts';
import { isId } from '../model/ids.ts';
import type { Operator } from '../model/operators.ts';
import { behaviourOf, shownField } from './cells.ts';
import type { CellContext } from './cells.ts';

const TYPED: ReadonlySet<string> = new Set(['text', 'longText', 'url', 'email', 'phone']);
/** These compare with the text of a cell, whatever it stands for. */
const BY_TEXT: ReadonlySet<Operator> = new Set<Operator>(['contains', 'doesNotContain']);
const isNamed = (value: unknown): boolean => isId('option', value) || isId('user', value) || isId('record', value);
/** A fixed value for a field that has become a text since: nobody wants the ID of the option or the person as the text. */
export const isIdAsText = (field: Field, value: unknown): boolean => TYPED.has(field.type) && isNamed(value);

/**
 * Whether a condition was made for another kind of field: the name of an option after the text became a select field, its ID after the way back, an option that
 * was removed. Every cell is different from such a value, so "is not" would let all records through.
 */
export function isLeftOver(field: Field, operator: Operator, operand: unknown, context: Pick<CellContext, 'field'>): boolean {
  if (operand === undefined || BY_TEXT.has(operator)) return false;
  const shown = shownField(field, context);
  const values: unknown[] = Array.isArray(operand) ? operand : [operand];
  switch (behaviourOf(field, context)) {
    case 'option': {
      const options = shown?.type === 'singleSelect' || shown?.type === 'multiSelect' ? shown.options.options : [];
      return values.some((value) => !options.some((option) => option.id === value));
    }
    case 'user': return values.some((value) => typeof value !== 'object' && !isId('user', value));
    case 'link': return values.some((value) => !isId('record', value));
    // A formula can give an ID as its text, a field that people fill in doesn't.
    case 'text': return shown !== undefined && TYPED.has(shown.type) && values.some((value) => typeof value !== 'string' || isNamed(value));
    default: return false;
  }
}
