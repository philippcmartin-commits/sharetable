import type { Id } from './ids.ts';

/** In front of the ID of a button where something stands beside fields. No field begins like this. */
const MARK = 'fld~';
export const asField = (buttonId: string): Id<'field'> => `${MARK}${buttonId}`;
export const buttonInField = (fieldId: string): string | null => (fieldId.startsWith(MARK) ? fieldId.slice(MARK.length) : null);
