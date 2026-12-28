import type { CreatedSync, SyncView } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { house } from '../house.ts';

/** Many changes of structure in an odd order, while records change too. At the end everything has to come to rest, and comparing once more must change nothing. */
const text = (name: string) => ({ name, type: 'text', options: {} });
const SEEDS = (process.env['SEEDS'] ?? '1,2,3').split(',').map(Number);

describe('syncs that are changed at random', () => {
  it.each(SEEDS)('come to rest (%i)', async (seed) => {
    let state = seed * 7919;
    const next = (most: number): number => { state = (state * 48271) % 2147483647; return state % most; };
    const pick = <T>(list: readonly T[]): T => list[next(list.length)]!;
    const h = await house();
    const { work, clients } = h;
    const { base } = work;
    const [firms, people] = [await h.table(base, 'Firms', [text('Firm')]), await h.table(base, 'People', [text('Person')])];
    const tables = [work.tasks, firms.id, people.id];
    for (const [from, to] of [[0, 1], [1, 2], [2, 0], [0, 0]] as const) await h.field(base, tables[from]!, { name: `L${from}${to}`, type: 'link', options: { tableId: tables[to], withReverse: next(3) > 0, single: next(3) === 0 } });
    const own = await h.table(clients, 'Own', [text('Name')]);
    const fieldsOf = (id: string): { id: string; type: string; to: string | null }[] => h.work.db.prepare("SELECT id, type, json_extract(options, '$.tableId') AS target FROM fields WHERE table_id = ? AND deleted_at IS NULL ORDER BY position").all(id).map((row) => ({ id: String(row['id']), type: String(row['type']), to: row['target'] as string | null }));
    const syncs = async (): Promise<SyncView[]> => (await work.must('ada', 'GET', h.syncsOf(clients))).syncs;
    const rowsOf = (id: string): string[] => work.db.prepare('SELECT id FROM records WHERE table_id = ? AND deleted_at IS NULL').all(id).map((row) => String(row['id']));
    const send = (method: string, path: string, body?: object) => work.send('ada', method, path, body);
    const wished = (id: string) => fieldsOf(id).filter((field, index) => index === 0 || next(4) > 0).map((field) => ({ fieldId: field.id, goesBack: next(2) === 0 }));
    const trashed: string[] = [];
    const steps: (() => Promise<unknown>)[] = [
      async () => { const from = pick(tables); const fields = wished(from); const near = [...new Set(fieldsOf(from).filter((field) => field.to && field.to !== from && fields.some((one) => one.fieldId === field.id)).map((field) => field.to!))].filter(() => next(2) === 0);
        return send('POST', h.syncsOf(clients), { sourceTableId: from, fields, mayCreate: next(2) === 0, mayDelete: next(2) === 0, along: near.map((id) => ({ sourceTableId: id, fields: wished(id) })) }); },
      async () => { const all = await syncs(); const one = all.length > 0 && pick(all); return one && next(3) === 0 && send('DELETE', `${h.syncsOf(clients)}/${one.id}`); },
      async () => { const all = await syncs(); const one = all.length > 0 && pick(all); return one && send('POST', `${h.syncsOf(clients)}/${one.id}/${pick(['pause', 'resume', 'resume', 'compare'])}`); },
      async () => { const all = await syncs(); const one = all.length > 0 && pick(all); return one && one.source && send('PATCH', `${h.syncsOf(clients)}/${one.id}`, { fields: wished(one.source.tableId) }); },
      async () => { const all = await syncs(); const one = all.length > 0 && pick(all); const names = one && one.fields.find(({ how, fieldId }) => how === 'names' && fieldId); return one && names && send('POST', `${h.syncsOf(clients)}/${one.id}/names`, { namesFieldId: names.fieldId, table: { id: own.id }, makes: next(2) === 0, name: `N${next(1e6)}` }); },
      async () => { const from = pick(tables); const link = fieldsOf(from).find(({ type }, index) => index > 0 && type === 'link');
        return link && send('PATCH', `${h.tableOf(base, from)}/fields/${link.id}`, { field: pick([{ type: 'link', options: { tableId: pick(tables) } }, { type: 'text', options: {} }, { type: 'link', options: { tableId: link.to, single: next(2) === 0 } }]), acceptLoss: true }); },
      async () => { const from = pick(tables); const field = pick(fieldsOf(from).slice(1)); if (field && next(3) === 0) { trashed.push(field.id); return send('DELETE', `${h.tableOf(base, from)}/fields/${field.id}`); } return undefined; },
      async () => { const id = trashed.pop(); return id && send('POST', `/bases/${base}/trash/restore`, { ids: [id] }); },
    ];
    const records: (() => Promise<unknown>)[] = [
      async () => { const id = pick(tables); return send('POST', `${h.tableOf(base, id)}/records`, { records: [{ fields: { [fieldsOf(id)[0]!.id]: `R${next(12)}` } }] }); },
      async () => { const id = pick(tables); const row = rowsOf(id); const link = fieldsOf(id).find(({ type }) => type === 'link' && next(2) === 0); return link && row.length > 0 && send('PATCH', `${h.tableOf(base, id)}/records`, { records: [{ id: pick(row), fields: { [link.id]: rowsOf(link.to!).filter(() => next(3) === 0).slice(0, 1 + next(3)) } }] }); },
      async () => { const id = pick(tables); const row = rowsOf(id); return row.length > 0 && send('PATCH', `${h.tableOf(base, id)}/records`, { records: [{ id: pick(row), fields: { [fieldsOf(id)[0]!.id]: `R${next(12)}` } }] }); },
      async () => { const id = pick(tables); const row = rowsOf(id); return row.length > 0 && next(3) === 0 && send('POST', `${h.tableOf(base, id)}/records/delete`, { ids: [pick(row)] }); },
    ];
    const faults: unknown[] = [];
    for (let nr = 0; nr < 90; nr += 1) {
      const reply = await pick(next(3) === 0 ? steps : records)() as { status?: number; body?: unknown } | undefined;
      if (reply?.status && reply.status >= 500) faults.push(reply.body);
      if (next(3) === 0) await h.settled();
    }
    await h.settled();
    for (const one of await syncs()) if (one.state === 'paused') await send('POST', `${h.syncsOf(clients)}/${one.id}/resume`);
    await h.settled();
    const events = () => Number(work.db.prepare('SELECT count(*) AS n FROM events').get()?.['n']);
    const before = events();
    for (const one of await syncs()) await send('POST', `${h.syncsOf(clients)}/${one.id}/compare`);
    await h.settled();
    expect(faults).toEqual([]);
    expect((await syncs()).map(({ reason }) => reason).filter((reason) => reason === 'problem')).toEqual([]);
    expect(events()).toBe(before);
  }, 25_000);
});
