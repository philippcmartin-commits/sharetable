import { newId } from '@sharetable/shared';
import type { Field, FieldType, Id, StoredCell, StoredRecord } from '@sharetable/shared';
import type { FilterContext } from '../../src/data/filter/compile.ts';

/** Invented fields, people and records for tests that need no database. */
export const people = { ada: newId('user'), ben: newId('user'), cleo: newId('user') };
export const options = { open: newId('option'), done: newId('option'), late: newId('option') };
const choices = [{ id: options.open, name: 'Open', color: 'blue' }, { id: options.done, name: 'Done', color: 'green' }, { id: options.late, name: 'Late, very', color: 'red' }];
export const clients = { acme: newId('record'), birch: newId('record') };
export const file = newId('attachment');
const tableId = newId('table');

export const field = <T extends FieldType>(type: T, options: unknown = {}): Extract<Field, { type: T }> =>
  ({ id: newId('field'), tableId, name: type, description: '', type, options }) as unknown as Extract<Field, { type: T }>;
export const select = field('singleSelect', { options: choices });
export const tags = field('multiSelect', { options: choices });
export const clientLink = field('link', { tableId: newId('table'), reverseFieldId: null, side: 'from', single: false });

export const record = (cells: Record<string, StoredCell>, more: Partial<StoredRecord> = {}): StoredRecord => ({
  id: newId('record'), tableId, number: 1, revision: 1, cells, createdAt: '2026-12-01T10:00:00.000Z', createdBy: people.ada,
  modifiedAt: '2026-12-24T23:30:00.000Z', modifiedBy: people.ben, ...more,
});
export function context(fields: Field[], more: Partial<FilterContext> = {}): FilterContext {
  const names: Record<string, string> = { [clients.acme]: 'Acme', [clients.birch]: 'Birch' };
  return {
    field: (id) => fields.find((one) => one.id === id), linkName: (id: Id<'record'>) => names[id] ?? '',
    user: (id) => (id === people.ada ? { name: 'Ada' } : id === people.ben ? { name: 'Ben' } : undefined),
    file: (id) => (id === file ? { filename: 'Plan.pdf', mediaType: 'application/pdf', size: 12 } : undefined),
    timeZone: 'Europe/Berlin', userId: people.ada, usersInMyGroups: new Set([people.ada, people.ben]), nowMs: Date.parse('2026-12-25T12:00:00Z'), ...more,
  };
}
