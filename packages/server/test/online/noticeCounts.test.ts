import { expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { AutomationMessage, Expression, Step } from '@sharetable/shared';
import { join, noticeStep, studio } from '../automationMail/studio.ts';

it('a person who is notified doesn’t learn how many records a hidden table has', async () => {
  const s = await studio();
  const { office } = s;
  const ben = await office.person('ben', 'editor');
  for (const name of ['One', 'Two', 'Three']) await office.add(office.log, { [office.entry]: name });
  await office.must('ada', 'PUT', `${office.inBase}/access`, { principal: { type: 'user', id: ben }, scope: { level: 'table', id: office.log }, role: 'none' });
  await office.signIn('ben');
  const find: Step = { id: newId('step'), description: '', type: 'findRecords', tableId: office.log, limit: 1000, by: { kind: 'conditions', filter: { match: 'all', items: [] } } };
  const records: Expression = { k: 'ref', from: find.id, path: ['records'] };
  await s.makes(find, noticeStep({ userIds: [ben], text: join('Number: ', { k: 'call', fn: 'length', args: [records] }) }));
  await s.start({});
  const { messages } = await office.must('ben', 'GET', '/me/inbox') as { messages: AutomationMessage[] };
  expect(messages.map(({ text }) => text)).toEqual(['Number: …']);
});
