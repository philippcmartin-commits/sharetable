import { describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { Actor, FilterGroup, Id } from '@sharetable/shared';
import type { Gate } from '../../src/data/gate.ts';
import { look, notSecret } from '../query/fixture.ts';
import { p, refusal, t, tables, users, where } from '../records/fixture.ts';
import { ada, atCall, ben, exportWorld, exporter } from './fixture.ts';

const { projects, tasks } = tables;
const reader = exporter({ permissions: { [projects]: ['record.read'] } });
const stranger = exporter({ permissions: { [projects]: [] } });
const actor = (one: Actor): Gate => ({ ...ada, actor: one });
const user = { kind: 'user', userId: users.ada, sessionId: newId('session') } as const;

describe('starting', () => {
  it.each<[string, Gate, string]>([
    ['without the permission', reader, 'notAllowed'], ['without reading', stranger, 'notFound'], ['with a read-only gate', { ...ada, readOnly: true }, 'notAllowed'],
    ['as someone else', actor({ ...user, viewingAs: { userId: users.ben, baseId: newId('base') } }), 'notAllowed'],
    ['with a token', actor({ kind: 'token', userId: users.ada, tokenId: newId('token'), baseIds: [], canWrite: true }), 'notAllowed'],
    ['as an automation', actor({ kind: 'automation', automationId: newId('automation'), runId: newId('run'), baseId: newId('base'), startedBy: users.ada, depth: 0 }), 'notAllowed'],
  ])('%s is refused and leaves nothing', (_, gate, code) => {
    const w = exportWorld();
    expect(() => w.begin(gate)).toThrow(refusal(code));
    expect([w.rows(), w.onDisk(), w.results]).toEqual([[], [], []]);
  });
  it('through a view with a hidden field is refused like a query, and works once the view may reveal', async () => {
    const w = exportWorld();
    w.create(projects, { [p.name]: 'Cheap', [p.budget]: 1 }, { [p.name]: 'Dear', [p.budget]: 9 });
    const who = exporter({ fields: { [p.budget]: 'hidden' } });
    const sort = [{ fieldId: p.budget, direction: 'desc' as const }];
    expect(() => w.begin(who, { viewId: w.view(projects, { sort }) })).toThrow(refusal('notAllowed', 'viewId'));
    for (const viewId of [newId('view'), w.view(projects, {}, users.ben), w.view(tasks, {})]) expect(() => w.begin(who, { viewId })).toThrow(refusal('notFound', 'viewId'));
    expect(() => w.begin(who, { viewId: w.view(projects, { type: 'form', title: '', intro: '', thanks: '', fields: [] }) })).toThrow(refusal('invalidRequest', 'viewId'));
    const lines = await w.table(who, { viewId: w.view(projects, { sort, mayReveal: true }) });
    expect(lines[0]).not.toContain('budget');
    expect(lines.slice(1).map((line) => line[0])).toEqual(['Dear', 'Cheap']);
  });
  it('is refused when there is no field to show', () => {
    const w = exportWorld();
    const all = [...ada.table(projects).fields.keys()];
    const viewId = w.view(projects, { fields: all.map((fieldId) => ({ fieldId, hidden: true })) });
    expect(() => w.begin(ada, { viewId })).toThrow(refusal('invalidRequest', 'viewId'));
    expect(() => w.begin(exporter({ fields: Object.fromEntries(all.map((id) => [id, 'hidden'])) }))).toThrow(refusal('invalidRequest'));
  });
});

/** Rights that are not what they were. The last ones only matter through a link. */
const changes: [string, Gate, string][] = [
  ['the role is gone', stranger, 'notFound'], ['export was taken away', reader, 'notAllowed'], ['a field was hidden', exporter({ fields: { [p.budget]: 'hidden' } }), 'notFound'],
  ['a record rule was added', exporter({ rows: { [projects]: [where(p.name, 'doesNotContain', 'secret')] } }), 'notFound'],
  ['linked records were hidden', exporter({ rows: { [tasks]: notSecret[tasks] ?? [] } }), 'notFound'],
  ['names of linked records were hidden', exporter({ links: { [tasks]: { recordFilters: null, nameReadable: false } } }), 'notFound'],
];
describe('when the rights change', () => {
  it.each(changes)('while it is written (%s) the export fails and leaves no file', async (_, after) => {
    for (const call of [2, 3]) {
      const w = exportWorld();
      w.create(projects, { [p.name]: 'secret', [p.budget]: 7 });
      let now = ada;
      const id = w.begin(atCall(call, () => now, () => { now = after; }));
      await w.exports.settled();
      expect(w.results).toEqual([{ exportId: id, viewId: null, failed: true, reason: 'changed' }]);
      expect([w.onDisk(), w.problems, w.state(id).status, w.state(id).problem]).toEqual([[], [], 'failed', 'changed']);
      await expect(w.text(id)).rejects.toThrow(refusal('notFound', 'exportId'));
    }
  });
  it.each(changes)('before the download (%s) there is no file any more', async (_, after, code) => {
    const w = exportWorld();
    w.create(projects, { [p.name]: 'secret' });
    const id = w.begin();
    await w.exports.settled();
    await expect(w.text(id, after)).rejects.toThrow(refusal(code));
    expect(() => w.state(id, after)).toThrow(refusal(code));
    expect(await w.text(id)).toContain('secret');
  });
  it('a record rule on the table alone is enough, in a file without any link', async () => {
    const w = exportWorld();
    const viewId = w.view(projects, { fields: [...ada.table(projects).fields.keys()].map((fieldId) => ({ fieldId, hidden: fieldId !== p.name })) });
    const id = w.begin(ada, { viewId });
    await w.exports.settled();
    expect(await w.text(id)).toBe('\ufeffname\r\n');
    expect(() => w.state(id, exporter({ rows: { [projects]: [where(p.name, 'doesNotContain', 'secret')] } }))).toThrow(refusal('notFound', 'exportId'));
  });
  it('members of a group only matter for a rule that asks for them', async () => {
    const inMyGroups: FilterGroup = { match: 'all', items: [{ match: 'any', items: [{ fieldId: p.owner, operator: 'isAnyOf', value: { actor: 'usersInMyGroups' } }] }] };
    const mine: FilterGroup = { match: 'all', items: [{ fieldId: p.owner, operator: 'is', value: { actor: 'currentUser' } }] };
    for (const [filter, works] of [[inMyGroups, false], [mine, true]] as const) {
      const w = exportWorld();
      const before = exporter({ rows: { [projects]: [filter] } });
      const id = w.begin(before);
      await w.exports.settled();
      const after = { ...before, usersInMyGroups: new Set([users.ada, users.ben]) };
      if (works) expect(w.state(id, after).status).toBe('ready');
      else expect(() => w.state(id, after)).toThrow(refusal('notFound'));
    }
  });
  it('a hidden field the file does not have changes nothing, one its view sorts by does', async () => {
    const w = exportWorld();
    const viewId = w.view(projects, { sort: [{ fieldId: p.budget, direction: 'asc' }], fields: [{ fieldId: p.budget, hidden: true }, { fieldId: p.status, hidden: true }] });
    const id = w.begin(ada, { viewId });
    await w.exports.settled();
    expect(w.state(id, exporter({ fields: { [p.status]: 'hidden' } })).status).toBe('ready');
    expect(() => w.state(id, exporter({ fields: { [p.budget]: 'hidden' } }))).toThrow(refusal('notFound'));
  });
  it('a column that became another type or went to the trash ends it', async () => {
    for (const change of ["UPDATE fields SET type = 'longText', options = '{\"rich\":false}' WHERE id = ?", "UPDATE fields SET deleted_at = 't' WHERE id = ?"]) {
      const w = exportWorld();
      w.create(projects, { [p.name]: 'House' });
      w.begin(atCall(2, () => ada, () => { w.db.prepare(change).run(p.name); w.store.memory.schemaChanged(w.store.memory.baseOf(projects) ?? 'appX'); }));
      await w.exports.settled();
      expect(w.results).toMatchObject([{ failed: true, reason: 'changed' }]);
    }
  });
});

describe('the download', () => {
  it('is only for the person who asked, in the table it belongs to', async () => {
    const w = exportWorld();
    const id = w.begin();
    await w.exports.settled();
    const unknown = refusal('notFound', 'exportId');
    await expect(w.text(id, ben)).rejects.toThrow(unknown);
    await expect(w.text(newId('export'))).rejects.toThrow(unknown);
    await expect(w.text(id, ada, tasks)).rejects.toThrow(unknown);
    await expect(w.text(id, actor({ ...user, viewingAs: { userId: users.ben, baseId: newId('base') } }))).rejects.toThrow(refusal('notAllowed'));
    expect(() => w.state(id, ben)).toThrow(unknown);
    expect(w.state(id)).toEqual({ id, status: 'ready', filename: 'Table 0 2026-12-25.csv', records: 0, size: expect.any(Number), problem: null, expiresAt: '2026-12-26T10:00:00.000Z' });
    // Another session of the same person.
    expect(await w.text(id, actor(user))).toContain('name');
  });
  it('ends when it expires, to the millisecond', async () => {
    const w = exportWorld();
    w.storage.hours = 2;
    const id = w.begin();
    await w.exports.settled();
    w.clock.ms += 2 * 3_600_000 - 1;
    expect(await w.text(id)).toContain('name');
    w.clock.ms += 1;
    await expect(w.text(id)).rejects.toThrow(refusal('notFound', 'exportId'));
    expect(() => w.state(id)).toThrow(refusal('notFound', 'exportId'));
  });
  it('of a file that is missing on the disk answers like an unknown one', async () => {
    const w = exportWorld();
    const id = w.begin();
    await w.exports.settled();
    await w.files.remove(w.onDisk()[0] ?? '');
    await expect(w.text(id)).rejects.toThrow(refusal('notFound', 'exportId'));
  });
});

it('values of hidden records do not come through lookups', async () => {
  const w = exportWorld();
  const [open, hidden] = w.create(tasks, { [t.title]: 'Dig' }, { [t.title]: 'secret job' });
  w.create(projects, { [p.name]: 'House', [p.tasks]: [open, hidden] });
  const [header = [], line = []] = await w.table(exporter({ rows: notSecret }));
  expect(line[header.indexOf('taskTitles')]).toBe('Dig');
  expect(line[header.indexOf('tasks')]).toBe('Dig');
  expect(look.taskTitles satisfies Id<'field'>).toBeTruthy();
});
