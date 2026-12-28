import { beforeEach, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { refused } from '../automationApi/office.ts';
import { list, source, studio } from './studio.ts';
import type { Studio } from './studio.ts';

let o: Studio;
let mood: Id<'field'>;
let task: Id<'record'>;
beforeEach(async () => {
  o = await studio();
  mood = await o.field(o.tasks, 'Mood', 'multiSelect', { options: [{ id: newId('option'), name: 'Good', color: 'red' }] });
  task = await o.add(o.tasks, { [o.name]: 'a' });
});
const choose = (who: string, id: string, value: unknown, query = '') => o.send(who, 'PATCH', `${o.records(o.tasks)}${query}`, { records: [{ id, fields: { [mood]: value } }], convertText: true });
const options = async () => (await o.must('ada', 'GET', o.inBase)).tables.find((one: { id: string }) => one.id === o.tasks).fields.find((one: { id: string }) => one.id === mood).options.options as { id: string; name: string; color: string }[];

it('two people who add the same option at once get one, in the next colour', async () => {
  await o.person('cy', 'creator');
  const other = await o.add(o.tasks, { [o.name]: 'b' });
  const [good] = await options();
  const answers = await Promise.all([choose('ada', task, [good?.id, 'Bright']), choose('cy', other, ['bright'])]);
  expect(answers.map(({ status }) => status)).toEqual([200, 200]);
  const now = await options();
  expect(now.map(({ name, color }) => [name, color])).toEqual([['Good', 'red'], ['Bright', 'cyan']]);
  expect(answers.map(({ body }) => body.records[0].fields[mood].map((one: { id: string }) => one.id))).toEqual([now.map(({ id }) => id), [now[1]?.id]]);
});
it('takes the right to change the field, and behind a page nobody has it', async () => {
  await o.person('bo', 'editor');
  await refused(choose('bo', task, ['Never']), 'invalidValue');
  const page = await o.page(list(source(o.tasks, [{ fieldId: mood, editable: true }])));
  await refused(choose('ada', task, ['Never'], `?page=${page}`), 'invalidValue');
  expect(await options()).toHaveLength(1);
});
