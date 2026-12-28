import type { CreatedSync, Id, SyncLogEntry, SyncView } from '@sharetable/shared';
import { office } from '../automationApi/office.ts';
import type { StartOptions } from '../../src/app/start.ts';

type Fields = Record<string, unknown>;
export interface Row { id: Id<'record'>; fields: Fields }
export interface Copy { id: Id<'sync'>; tableId: Id<'table'>; /** The field in the copy that belongs to this one of the source. */ of(sourceId: string): Id<'field'> }
export type House = Awaited<ReturnType<typeof house>>;

/** A whole server with two bases: "Work" has invented tasks, "Clients" gets a copy of them. Ada owns both. */
export async function house(more: Partial<StartOptions> = {}) {
  const work = await office(more);
  const { must } = work;
  const clients: Id<'base'> = (await must('ada', 'POST', `/workspaces/${work.workspaceId}/bases`, { name: 'Clients', timeZone: 'Europe/Berlin' })).id;
  const tableOf = (base: string, tableId: string): string => `/bases/${base}/tables/${tableId}`;
  const settled = async (): Promise<void> => { await work.settled(); await work.running.parts.syncs.quiet(); };
  const fieldsOf = (id: string): Map<string, Id<'field'>> => new Map(work.db.prepare('SELECT source_field_id, field_id FROM sync_fields WHERE sync_id = ?').all(id).map((row) => [String(row['source_field_id']), row['field_id'] as Id<'field'>]));
  const copyOf = ({ id, tableId }: Pick<CreatedSync, 'id' | 'tableId'>): Copy => {
    const known = fieldsOf(id);
    return { id, tableId, of: (sourceId) => { const found = known.get(sourceId) ?? fieldsOf(id).get(sourceId); if (!found) throw new Error(`${sourceId} is not synced`); return found; } };
  };
  return {
    work, clients, settled, tableOf, copyOf, syncsOf: (base: string) => `/bases/${base}/syncs`,
    /** Waits until the copy is complete. `back`: fields whose changes go to the source. */
    async sync(fields: readonly string[], { back = [], who = 'ada', into = clients, from = work.tasks, ...rest }: { back?: readonly string[]; who?: string; into?: string; from?: string } & Record<string, unknown> = {}): Promise<Copy> {
      const made: CreatedSync = await must(who, 'POST', `/bases/${into}/syncs`, { sourceTableId: from, fields: fields.map((fieldId) => ({ fieldId, goesBack: back.includes(fieldId) })), ...rest });
      await settled();
      return copyOf(made);
    },
    async view(id: string, base: string = clients, who = 'ada'): Promise<SyncView> {
      const found = (await must(who, 'GET', `/bases/${base}/syncs`)).syncs.find((one: SyncView) => one.id === id);
      if (!found) throw new Error('This sync is not in the list');
      return found;
    },
    log: async (id: string, base: string = clients, who = 'ada'): Promise<SyncLogEntry[]> => (await must(who, 'GET', `/bases/${base}/syncs/${id}/log`)).entries,
    rows: async (base: string, tableId: string, who = 'ada'): Promise<Row[]> => (await must(who, 'POST', `${tableOf(base, tableId)}/records/query`, {})).records,
    /** What one field says in the whole table, in the order of the records. */
    async column(base: string, tableId: string, fieldId: string): Promise<unknown[]> { return (await this.rows(base, tableId)).map((row) => row.fields[fieldId] ?? null); },
    add: async (base: string, tableId: string, fields: Fields, who = 'ada'): Promise<Id<'record'>> => (await must(who, 'POST', `${tableOf(base, tableId)}/records`, { records: [{ fields }] })).records[0].id,
    change: async (base: string, tableId: string, id: string, fields: Fields, who = 'ada'): Promise<void> => { await must(who, 'PATCH', `${tableOf(base, tableId)}/records`, { records: [{ id, fields }] }); },
    trash: async (base: string, tableId: string, ids: readonly string[], who = 'ada'): Promise<void> => { await must(who, 'POST', `${tableOf(base, tableId)}/records/delete`, { ids }); },
    async table(base: string, name: string, fields: object[]): Promise<{ id: Id<'table'>; fields: Id<'field'>[] }> {
      const { id, fieldIds } = await must('ada', 'POST', `/bases/${base}/tables`, { name, fields });
      return { id, fields: fieldIds };
    },
    field: async (base: string, tableId: string, field: object): Promise<Id<'field'>> => (await must('ada', 'POST', `${tableOf(base, tableId)}/fields`, field)).id,
    /** A role in one of the bases, for somebody who is there already. */
    async grant(id: string, base: string, role: string): Promise<void> { await must('ada', 'PUT', `/bases/${base}/access`, { principal: { type: 'user', id }, scope: { level: 'base', id: base }, role }); },
    events: (tableId: string): number => Number(work.db.prepare('SELECT count(*) AS count FROM events WHERE table_id = ?').get(tableId)?.['count']),
  };
}
