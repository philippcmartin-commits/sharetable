import { expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import { p, tables } from '../records/fixture.ts';
import { contentSite } from './contentSite.ts';

const { projects } = tables;

it('a conversation: write, answer, react, read, remove', async () => {
  const s = await contentSite();
  const comments = `${projects}/records/${s.create(projects, { [p.name]: 'House' })}/comments`;
  const [cora, vera, sam] = [await s.member('Cora', 'commenter'), await s.member('Vera', 'viewer'), await s.member('Sam', null)];
  const first = await cora.send('POST', comments, { text: '  <b>Hello</b>  ' });
  expect(first).toMatchObject({ status: 200, body: { text: '<b>Hello</b>', replyTo: null, author: { id: cora.id, name: 'Cora' }, own: true, reactions: [] } });
  expect((await cora.send('POST', comments, { text: 'Answer', replyTo: first.body.id })).body).toMatchObject({ replyTo: first.body.id });
  expect((await cora.send('PUT', `${comments}/${first.body.id}/reactions`, { emoji: '👍', on: true })).body.reactions).toEqual([{ emoji: '👍', count: 1, own: true, users: [{ id: cora.id, name: 'Cora' }] }]);
  const list = await vera.send('GET', comments);
  expect(list.headers.get('content-type')).toContain('application/json');
  expect(list.body).toMatchObject({ next: null, comments: expect.arrayContaining([expect.objectContaining({ text: 'Answer', own: false })]) });
  expect(list.text).not.toContain('example.com');
  expect((await vera.send('GET', `${comments}?before=${newId('comment')}`)).code).toBe('notFound');
  expect((await vera.send('POST', comments, { text: 'x' })).code).toBe('notAllowed');
  expect((await sam.send('GET', comments)).code).toBe('notFound');
  expect((await sam.send('POST', comments, { text: 'x' })).code).toBe('notFound');
  expect((await cora.send('DELETE', `${comments}/${first.body.id}`)).status).toBe(200);
  expect((await vera.send('GET', comments)).text).not.toContain('Hello');
});
it('empty or endless texts and things that are no emoji are refused', async () => {
  const s = await contentSite();
  const comments = `${projects}/records/${s.create(projects, {})}/comments`;
  const cora = await s.member('Cora', 'commenter');
  for (const text of ['', '   ', 'x'.repeat(10_001)]) expect((await cora.send('POST', comments, { text })).code).toBe('invalidRequest');
  const { body } = await cora.send('POST', comments, { text: 'x'.repeat(10_000) });
  for (const emoji of ['', ' ', 'a b', '\n', '\u0000', '\u202e👍', '\u200d', '\ufe0f', 'x'.repeat(41)]) expect((await cora.send('PUT', `${comments}/${body.id}/reactions`, { emoji, on: true })).code, JSON.stringify(emoji)).toBe('invalidRequest');
  for (const emoji of ['👍', '❤️', '👩‍👩‍👧‍👦', '🏴󠁧󠁢󠁥󠁮󠁧󠁿', '1️⃣', '👍🏽']) expect((await cora.send('PUT', `${comments}/${body.id}/reactions`, { emoji, on: true })).status, emoji).toBe(200);
});
it('reading comments counts towards the read limit, like one record a page', async () => {
  const s = await contentSite();
  const comments = `${projects}/records/${s.create(projects, {})}/comments`;
  const vera = await s.member('Vera', 'viewer');
  s.limits.records = 2;
  expect([await vera.send('GET', comments), await vera.send('GET', comments), await vera.send('GET', comments)].map((reply) => reply.status)).toEqual([200, 200, 429]);
});
it('the inbox counts for the read limit like every other list of records', async () => {
  const s = await contentSite();
  const [cora, vera] = [await s.member('Cora', 'commenter'), await s.member('Vera', 'viewer')];
  for (const name of ['A', 'B', 'C']) await cora.send('POST', `${projects}/records/${s.create(projects, { [p.name]: name })}/comments`, { text: `@[${vera.id}]` });
  s.limits.records = 5;
  expect((await vera.send('GET', '/api/v1/me/inbox')).body.records).toHaveLength(3);
  expect((await vera.send('GET', '/api/v1/me/inbox')).code).toBe('readLimitReached');
  expect((await vera.send('GET', '/api/v1/me/inbox/count')).body).toEqual({ unread: 3 });
});
