import type { Id } from '@sharetable/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { studio } from '../../pages/studio.ts';
import type { Studio } from '../../pages/studio.ts';
import { copying } from './copying.ts';

let s: Studio;
let c: ReturnType<typeof copying>;
let empty: Id<'record'>;
/** By name. An option ID in a text is only a text. */
const begins: Record<string, unknown> = {};
beforeAll(async () => {
  s = await studio();
  c = copying(s);
  // Made before there were defaults, so its cells are empty.
  empty = await s.add(s.tasks, { [s.name]: 'Empty' });
  const open = c.fields(s.tasks)['Status']?.['options'].options[0].id as string;
  const set = (id: string, field: object) => s.must('ada', 'PATCH', `${s.inBase}/tables/${s.tasks}/fields/${id}`, { field });
  Object.assign(begins, { Status: { is: 'value', value: open }, Notes: { is: 'value', value: open }, Hours: { is: 'value', value: 8 }, Day: { is: 'now' } });
  await s.field(s.tasks, 'Day', 'date', { format: 'iso' });
  for (const [name, one] of Object.entries(begins)) await set(c.fields(s.tasks)[name]?.['id'], { default: one });
}, 30_000);
const stored = (field?: Record<string, any>): unknown => JSON.parse(field?.['default_value'] ?? 'null');

describe('what new records begin with', () => {
  it('comes along with a table, with the options of the copy, and no empty cell is filled', async () => {
    const copy = await c.table(s.tasks);
    const fields = c.fields(copy);
    const option = fields['Status']?.['options'].options[0].id as string;
    expect(option).not.toBe((begins['Status'] as { value: string }).value);
    for (const [name, one] of Object.entries(begins)) expect(stored(fields[name]), name).toEqual(name === 'Status' ? { is: 'value', value: option } : one);
    expect(c.records(copy).map(({ cells }) => cells)).toEqual([{ [fields['Name']?.['id']]: 'Empty' }]);
    const made = await s.add(copy, {});
    expect((await c.seen(copy))[made]).toMatchObject({ [fields['Status']?.['id']]: { id: option }, [fields['Hours']?.['id']]: 8, [fields['Day']?.['id']]: '2026-12-14' });
  });
  it('comes along with a field, and no empty cell is filled', async () => {
    const [status, notes] = [await c.field(s.tasks, s.status), await c.field(s.tasks, s.notes)];
    const fields = c.fields(s.tasks);
    const option = fields['Status copy']?.['options'].options[0].id as string;
    expect([stored(fields['Status copy']), stored(fields['Notes copy'])]).toEqual([{ is: 'value', value: option }, begins['Notes']]);
    expect((await c.seen(s.tasks))[empty]).toMatchObject({ [status]: null, [notes]: null });
    const made = await s.add(s.tasks, {});
    expect((await c.seen(s.tasks))[made]).toMatchObject({ [status]: { id: option } });
  });
  it('is told only to those who may change fields', async () => {
    await s.person('eve', 'editor');
    await c.table(s.tasks, { name: 'Told' });
    const text = async (who: string): Promise<string> => JSON.stringify(await s.must(who, 'GET', s.inBase));
    expect(await text('ada')).toContain('"default"');
    expect(await text('eve')).not.toContain('"default"');
  });
});
