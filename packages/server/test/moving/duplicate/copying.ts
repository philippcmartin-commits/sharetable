import type { Id, MoveState } from '@sharetable/shared';
import { vi } from 'vitest';
import { CopiedFiles } from '../../../src/data/moving/duplicate/files.ts';
import type { Studio } from '../../pages/studio.ts';

type Row = Record<string, any>;
/** Short ways to copy, and to look at what is in the database. */
export function copying(s: Pick<Studio, 'must' | 'send' | 'inBase' | 'running'>) {
  const db = () => s.running.parts.store.db;
  const rows = (sql: string, ...values: string[]): Row[] => db().prepare(sql).all(...values);
  const finished = async (who: string, move: MoveState): Promise<MoveState> => { await s.running.parts.moving.settled(); return s.must(who, 'GET', `/moves/${move.id}`); };
  const start = (tableId: string, body: object = {}, who = 'ada'): Promise<MoveState> => s.must(who, 'POST', `${s.inBase}/tables/${tableId}/duplicate`, body);
  return {
    rows, finished, start,
    async table(tableId: string, body: object = {}, who = 'ada'): Promise<Id<'table'>> {
      const { status, problem, tableId: made } = await finished(who, await start(tableId, body, who));
      if (status !== 'ready' || !made) throw new Error(`${status} ${problem}`);
      return made;
    },
    field: async (tableId: string, fieldId: string, body: object = {}, who = 'ada'): Promise<Id<'field'>> => (await s.must(who, 'POST', `${s.inBase}/tables/${tableId}/fields/${fieldId}/duplicate`, body)).id,
    /** By name, as they are stored. */
    fields: (tableId: string): Record<string, Row> => Object.fromEntries(rows('SELECT * FROM fields WHERE table_id = ? AND deleted_at IS NULL ORDER BY position', tableId).map((row) => [row['name'], { ...row, options: JSON.parse(row['options']) }])),
    records: (tableId: string): Row[] => rows('SELECT * FROM records WHERE table_id = ? AND deleted_at IS NULL ORDER BY number', tableId)
      .map((row) => ({ ...row, cells: JSON.parse(row['cells']), computed: JSON.parse(row['computed']), edited_at: JSON.parse(row['edited_at'] ?? 'null') })),
    /** What a person gets from the API, by record ID. */
    seen: async (tableId: string, who = 'ada'): Promise<Record<string, Row>> => Object.fromEntries((await s.must(who, 'POST', `${s.inBase}/tables/${tableId}/records/query`, {})).records.map((one: Row) => [one['id'], one['fields']])),
  };
}
/** Everything with other IDs, as text, so that two things can be compared that differ only in them. */
export function renewed<T>(thing: T, ids: ReadonlyMap<string, string>): T {
  return JSON.parse(JSON.stringify(thing).replace(/\b[a-z]{3}[A-Za-z0-9]{10,}\b/g, (id) => ids.get(id) ?? id)) as T;
}
/** Holds the next copy after its first records until this is done. */
export function during(work: () => Promise<unknown>): void {
  const { settle } = CopiedFiles.prototype;
  vi.spyOn(CopiedFiles.prototype, 'settle').mockImplementationOnce(async function (this: CopiedFiles) { await work(); await settle.call(this); });
}
