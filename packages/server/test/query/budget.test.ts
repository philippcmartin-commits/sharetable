import { describe, expect, it } from 'vitest';
import type { Actor } from '@sharetable/shared';
import { newId } from '@sharetable/shared';
import { recordHistory } from '../../src/data/query/history.ts';
import { readRecord, readWritten } from '../../src/data/query/read.ts';
import { p, refusal, tables, users } from '../records/fixture.ts';
import { person, world } from './fixture.ts';

const { projects, tasks } = tables;
const token = (): Actor => ({ kind: 'token', userId: users.ada, tokenId: newId('token'), baseIds: [], canWrite: true });
const full = ['readLimitReached', 'You have read the most records allowed per hour. Try again later.'];
const start = (limits: Parameters<typeof world>[0]) => { const w = world(limits); w.create(projects, ...Array.from({ length: 12 }, (_, index) => ({ [p.name]: `P${index}` }))); return w; };

describe('the read limit', () => {
  it('counts records of every kind of answer, refuses before going over and says when to come back', async () => {
    const w = start({ limits: { sessionRecordsPerHour: 10 } });
    const ada = person();
    const { records } = await w.query(ada, projects, { pageSize: 6 });
    const id = records[0]?.id as `rec${string}`;
    readRecord(w.reads, ada, projects, id);
    await recordHistory(w.reads, ada, projects, id);
    w.clock.ms += 20 * 60_000;
    // Nine would be reached, eleven not. A refused answer counts nothing.
    expect(await w.refused(ada, projects, { pageSize: 3 })).toEqual(full);
    expect(readWritten(w.reads, ada, projects, records.slice(0, 2).map((record) => record.id as typeof id), false).records).toHaveLength(2);
    for (const again of [() => readRecord(w.reads, ada, projects, id), () => readRecord(w.reads, ada, projects, 'recAAAAAAAAAAAAAA'), () => readWritten(w.reads, ada, projects, [id], false)]) {
      expect(again).toThrow(expect.objectContaining({ code: 'readLimitReached', retryAfter: 40 * 60 }) as Error);
    }
    await expect(recordHistory(w.reads, ada, projects, id)).rejects.toEqual(refusal('readLimitReached'));
    expect(await w.refused(ada, projects, { search: 'nothing' })).toEqual(full);
    w.clock.ms += 40 * 60_000;
    expect(await w.refused(ada, projects, { pageSize: 10 })).toBe('answered');
  });
  it('is one per person for all their sessions, and a smaller one for all their tokens', async () => {
    const w = start({ limits: { sessionRecordsPerHour: 8, tokenRecordsPerHour: 4 } });
    expect(await w.refused(person(), projects, { pageSize: 5 })).toBe('answered');
    expect(await w.refused(person(), projects, { pageSize: 5 })).toEqual(full);
    expect(await w.refused(person({ actor: token() }), projects, { pageSize: 4 })).toBe('answered');
    expect(await w.refused(person({ actor: token() }), projects, { pageSize: 1 })).toEqual(full);
    expect(await w.refused(person({ userId: users.ben }), projects, { pageSize: 5 })).toBe('answered');
    // While viewing as someone else the admin reads.
    expect(await w.refused(person({ userId: users.ben, actor: { kind: 'user', userId: users.ada, sessionId: 'sesX', viewingAs: { userId: users.ben, baseId: 'appX' } } }), projects, { pageSize: 5 })).toEqual(full);
  });
  it('does not apply on tables with the export permission, and only there', async () => {
    const w = start({ limits: { sessionRecordsPerHour: 1, pageWithoutExport: 5 } });
    const half = person({ permissions: { [projects]: ['record.read', 'export'], [tasks]: ['record.read'] } });
    expect((await w.query(half, projects, { pageSize: 1000 })).records).toHaveLength(12);
    w.create(tasks, {}, {});
    expect(await w.refused(half, tasks, {})).toEqual(full);
    const automation: Actor = { kind: 'automation', automationId: newId('automation'), runId: newId('run'), baseId: 'appX', startedBy: null, depth: 1 };
    expect(await w.refused(person({ actor: automation }), tasks, {})).toBe('answered');
  });
  it('is reported once per hour', async () => {
    const w = start({ limits: { sessionRecordsPerHour: 2 } });
    const ada = person();
    for (let round = 0; round < 3; round += 1) await w.refused(ada, projects, {});
    expect(w.reached).toEqual([{ actor: ada.actor, userId: users.ada, tableId: projects, limit: 2 }]);
    w.clock.ms += 60 * 60_000;
    await w.refused(ada, projects, {});
    expect(w.reached).toHaveLength(2);
  });
  it('cuts pages for people without export', async () => {
    const w = start({ limits: { pageWithoutExport: 5 } });
    const { records, cursor } = await w.query(person(), projects, { pageSize: 1000 });
    expect(records).toHaveLength(5);
    expect(cursor).not.toBeNull();
  });
});
