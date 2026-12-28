import type { Id } from '@sharetable/shared';
import { beforeAll, expect, it } from 'vitest';
import { create, from, say } from '../automations/running.ts';
import type { ContentSite } from '../handlers/contentSite.ts';
import { Screen } from '../live/screen.ts';
import { list, source, studio } from '../pages/studio.ts';
import type { Studio } from '../pages/studio.ts';

/** A default value stands in fields that some people don't see. They try every way to learn it. */
const SECRET = 'Margin 38 percent';
let s: Studio;
let page: Id<'page'>;
beforeAll(async () => {
  s = await studio();
  await s.person('eve', 'editor');
  await s.fieldRule('eve', s.notes, 'hidden');
  await s.role('guest', 'interface', s.portal, 'editor');
  page = await s.page(list(source(s.tasks, [{ fieldId: s.name, editable: true }], { allowCreate: true })));
  await s.must('ada', 'PATCH', `${s.inBase}/tables/${s.tasks}/fields/${s.notes}`, { field: { default: { is: 'value', value: SECRET } } });
}, 60_000);
const notesOf = (id: string): unknown => (JSON.parse(String(s.db.prepare('SELECT cells FROM records WHERE id = ?').get(id)?.['cells'])) as Record<string, unknown>)[s.notes];
const quiet = (what: string, answer: unknown): void => { for (const word of [SECRET, s.notes]) expect(JSON.stringify(answer), what).not.toContain(word); };

it('an editor who does not see the field writes it with every new record, and learns nothing', async () => {
  const { parts, url } = s.running;
  const port = Number(new URL(url).port);
  const screen = await Screen.open({ live: parts.live, port } as ContentSite, { headers: { cookie: s.cookieOf('eve'), origin: `http://127.0.0.1:${port}` } });
  await screen.watchAll([{ tableId: s.tasks, records: [] }], s.base as Id<'base'>);
  const records = s.records(s.tasks);
  const made = await s.must('eve', 'POST', records, { records: [{ fields: { [s.name]: 'One' } }, { fields: {} }] });
  quiet('the answer', made);
  expect(made.records.map(({ id }: { id: string }) => notesOf(id))).toEqual([SECRET, SECRET]);
  const [{ id }] = made.records;
  quiet('the base', await s.must('eve', 'GET', s.inBase));
  quiet('the record', await s.must('eve', 'GET', `${records}/${id}`));
  quiet('the list', await s.must('eve', 'POST', `${records}/query`, {}));
  quiet('the history', await s.must('eve', 'GET', `${records}/${id}/history`));
  await screen.news();
  quiet('the live updates', screen.texts);
  // Sending the field, or asking to change its default value, answers like a field that isn't there.
  const missing = `${s.notes.slice(0, -4)}zzzz`;
  const answers = await Promise.all([s.notes, missing].map(async (field) => {
    const { status, body } = await s.send('eve', 'POST', records, { records: [{ fields: { [field]: 'x' } }] });
    return JSON.stringify([status, body.error.code, body.error.message]).replaceAll(field, 'field');
  }));
  expect(answers[0]).toBe(answers[1]);
  expect((await s.send('eve', 'PATCH', `${s.inBase}/tables/${s.tasks}/fields/${s.notes}`, { field: { default: null } })).code).toBe('notAllowed');
});
it('and the history of those who see the field has it as a part of the creation', async () => {
  const id = await s.add(s.tasks, { [s.name]: 'Two' });
  const { body } = await s.send('ada', 'GET', `${s.records(s.tasks)}/${id}/history`);
  expect(JSON.stringify(body)).toContain(SECRET);
});
it('a page of an interface tells nothing either', async () => {
  const records = `${s.records(s.tasks)}`;
  const made = await s.must('guest', 'POST', `${records}?page=${page}`, { records: [{ fields: { [s.name]: 'Through a page' } }] });
  expect(notesOf(made.records[0].id)).toBe(SECRET);
  quiet('the answer', made);
  quiet('the page', await s.read(page));
  // Also not to somebody who may know it, because a page only has what stands on it.
  expect(JSON.stringify(await s.read(page, 'ada'))).not.toContain(SECRET);
});
it('an automation gets default values, and starts with what a new record has', async () => {
  await s.automation({ type: 'recordCreated', tableId: s.tasks }, [create(s.log, { [s.entry]: from('trigger', 'cells', s.notes) })], 'Copies');
  await s.add(s.tasks, { [s.name]: 'Three' });
  await s.settled();
  expect(await s.column(s.log, s.entry)).toEqual([SECRET]);
  await s.automation({ type: 'recordCreated', tableId: s.log }, [create(s.tasks, { [s.name]: say('Made by itself') })], 'Makes one');
  await s.must('ada', 'POST', s.records(s.log), { records: [{ fields: { [s.entry]: 'Go' } }] });
  await s.settled();
  const row = s.db.prepare("SELECT id FROM records WHERE table_id = ? AND cells LIKE '%Made by itself%'").get(s.tasks);
  expect(notesOf(String(row?.['id']))).toBe(SECRET);
});
