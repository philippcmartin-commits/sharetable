import { phrase, spoken } from '@toastable/shared';
import type { CellError } from '@toastable/shared';

/**
 * Everything a cell can say instead of a result. It is stored in English and told when somebody reads it. A test looks that none is missing here.
 * What stands in no line is told as it is: `ERROR("…")` shows what the author of the formula wrote, and that is never translated.
 */
export const CELL_MESSAGES: ReadonlySet<string> = new Set([
  phrase('A date is needed'),
  phrase('A list has at most 10000 entries'),
  phrase('A logarithm of base one is not possible'),
  phrase('A negative step needs a negative number'),
  phrase('A number is needed'),
  phrase('A single value is needed, not a list'),
  phrase('A step of zero is not possible'),
  phrase('A text has at most 100000 characters'),
  phrase('A text with one clear number is needed'),
  phrase('AM or PM is needed'),
  phrase('Division by zero'),
  phrase('Division by zero is not possible'),
  phrase('The base must be positive'),
  phrase('The count cannot be negative'),
  phrase('The field this lookup shows was deleted'),
  phrase('The field this rollup reads was deleted'),
  phrase('The link of this field was deleted'),
  phrase('The logarithm of zero or a negative number is not a number'),
  phrase('The message is too long'),
  phrase('The occurrence must be 1 or more'),
  phrase('The result is not a number'),
  phrase('The result is out of range'),
  phrase('The result is too large'),
  phrase('The square root of a negative number is not a number'),
  phrase('The start day must be Sunday or Monday'),
  phrase('The start must be 1 or more'),
  phrase('The texts of a list have at most 1000000 characters together'),
  phrase('There is no field with this name'),
  phrase('This date does not exist'),
  phrase('This date is out of range'),
  phrase('This field needs itself'),
  phrase('This is no address that a button can open. It has to begin with https://, http://, mailto: or tel:'),
  phrase('This formula is missing'),
  phrase('This formula reports an error'),
  phrase('This locale is not known'),
  phrase('This pattern is not valid'),
  phrase('This pattern is too long'),
  phrase('This pattern is too much work for a text of this length'),
  phrase('This text cannot be encoded'),
  phrase('This text does not fit the pattern'),
  phrase('This text is not a date'),
  phrase('This text is too long'),
  phrase('This time zone is not known'),
  phrase('This unit is not known'),
]);
export const toldError = (cell: CellError): CellError => (CELL_MESSAGES.has(cell.message) ? { ...cell, message: spoken(cell.message) } : cell);
