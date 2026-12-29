import { nextOptionColor } from '@toastable/shared';
import type { ReadSelect } from '@toastable/shared';

/** An option or a linked record that only has a name so far. The server makes it together with the change of the cell. */
interface NewItem { name: string }
export const isNew = (value: unknown): value is NewItem => typeof value === 'object' && value !== null && 'name' in value && !('id' in value);
export const namesOfNew = (value: unknown): string[] => (Array.isArray(value) ? value : [value]).filter(isNew).map(({ name }) => name);

const MARK = 'new ';
/** In place of an ID while it has none, in a list and in a cell. */
export const idOfNew = (name: string): string => `${MARK}${name}`;
/** The option as it will look, until the server has made it. `count`: how many the field has by then. */
export const guessedOption = (name: string, count: number): ReadSelect => ({ id: idOfNew(name) as ReadSelect['id'], name, color: nextOptionColor(count) });
export const nameOfNew = (id: string): string | null => (id.startsWith(MARK) ? id.slice(MARK.length) : null);
