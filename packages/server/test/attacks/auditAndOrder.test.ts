import { beforeAll, describe, expect, it } from 'vitest';
import { studio, list, source, when } from '../pages/studio.ts';
import type { Studio } from '../pages/studio.ts';

let s: Studio;
beforeAll(async () => { s = await studio(); }, 30_000);
const installation = (who: string, permission: string) => s.must('ada', 'PUT', '/installation-permissions', { principal: { type: 'user', id: s.people.get(who) }, permission });
const group = async (name: string, ...who: string[]): Promise<string> => {
  const { id } = await s.must('ada', 'POST', '/groups', { name });
  if (who.length > 0) await s.must('ada', 'PATCH', `/groups/${id}`, { add: who.map((one) => s.people.get(one)) });
  return id;
};

describe('the audit log, read by somebody who manages users and has no base', () => {
  it('names nothing that stands in a base', async () => {
    await s.person('uma', null);
    await installation('uma', 'users.manage');
    await s.signIn('uma');
    await s.must('ada', 'POST', s.records(s.tasks), { records: [{ fields: { [s.status]: 'SECRETOPTION' } }], convertText: true });
    await s.must('ada', 'POST', `${s.inBase}/tables`, { name: 'SECRETTABLE', fields: [{ name: 'SECRETFIELD', type: 'text', options: {} }] });
    await s.must('ada', 'PATCH', `${s.inBase}/tables/${s.tasks}`, { description: 'SECRETDESCRIPTION' });
    await s.send('ada', 'POST', `${s.inBase}/tables/${s.tasks}/fields`, { name: 'Bad', type: 'formula', options: { formula: '{SECRETFORMULA}' } });
    await s.must('ada', 'PUT', `${s.inBase}/ai-instructions`, { text: 'SECRETINSTRUCTION', ifRevision: (await s.must('ada', 'GET', `${s.inBase}/ai-instructions`)).revision });
    await s.must('ada', 'PUT', `${s.inBase}/record-rules`, { principal: { type: 'user', id: s.people.get('guest') }, tableId: s.tasks, records: when(s.name, 'is', 'SECRETRULE') });
    await s.page(list(source(s.tasks, [s.name], { filter: when(s.name, 'is', 'SECRETFILTER') })), 'SECRETPAGE');
    await s.signIn('uma');
    const text = JSON.stringify(await s.must('uma', 'GET', '/audit'));
    expect([...new Set(text.match(/SECRET[A-Z]+/g) ?? [])]).toEqual([]);
  });
});

describe('a user manager and a group that closes something', () => {
  it('can not open it by leaving, by removing the group or by a new one', async () => {
    await s.person('max', null);
    await s.person('mia', null);
    const [staff, closed] = [await group('Staff', 'max', 'mia'), await group('Closed', 'max', 'mia')];
    await s.must('ada', 'PUT', `/workspaces/${s.workspaceId}/access`, { principal: { type: 'group', id: staff }, scope: { level: 'workspace', id: s.workspaceId }, role: 'editor' });
    await s.must('ada', 'PUT', `${s.inBase}/field-rules`, { principal: { type: 'group', id: closed }, fieldId: s.hours, access: 'hidden' });
    await installation('max', 'users.manage');
    await s.signIn('max'); await s.signIn('mia');
    const fields = async (who: string) => (await s.must(who, 'GET', s.inBase)).tables.find((table: { id: string }) => table.id === s.tasks).fields.length;
    expect([await fields('max'), await fields('mia')]).toEqual([3, 3]);
    const tries = [
      await s.send('max', 'PATCH', `/groups/${closed}`, { remove: [s.people.get('max')] }), await s.send('max', 'PATCH', `/groups/${closed}`, { userIds: [] }),
      await s.send('max', 'PATCH', `/groups/${closed}`, { remove: [s.people.get('mia')] }), await s.send('max', 'DELETE', `/groups/${closed}`),
    ];
    await s.signIn('max'); await s.signIn('mia');
    expect([await fields('max'), await fields('mia')]).toEqual([3, 3]);
  });
});
