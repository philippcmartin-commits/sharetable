import { ID_PREFIXES } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';

/** IDs of a parcel only have to fit together, so they are made of the numbers in Baserow (at most `MOST_ID`). Those count in the whole server, except for rows. */
const idFor = <K extends 'table' | 'field' | 'option' | 'user' | 'view'>(kind: K) => (number: number): Id<K> => `${ID_PREFIXES[kind]}${String(number).padStart(14, '0')}` as Id<K>;
export const tableId = idFor('table');
export const fieldId = idFor('field');
export const optionId = idFor('option');
export const userId = idFor('user');
export const viewId = idFor('view');
export const recordId = (table: number, row: number): Id<'record'> => `rec${table.toString(36).padStart(6, '0')}${row.toString(36).padStart(8, '0')}`;
