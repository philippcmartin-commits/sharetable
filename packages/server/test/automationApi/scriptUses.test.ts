import { expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { DraftStep, Trigger } from '@sharetable/shared';
import { script } from '../automations/running.ts';
import { office, refused } from './office.ts';

const paths = (problems: { path: (string | number)[]; message: string }[]) => problems.map(({ path, message }) => [path.join('.'), message]);

it('what is missing in a script step', async () => {
  const o = await office();
  await o.must('ada', 'POST', `${o.inBase}/secrets`, { name: 'KEY', value: 'invented-value' });
  const trigger: Trigger = { type: 'recordCreated', tableId: o.tasks };
  const problems = async (step: DraftStep) => paths((await o.must('ada', 'POST', o.all, { name: 'A', draft: { trigger, steps: [step] } })).problems);
  expect(await problems(script('return 1', { secretNames: ['KEY'], outputs: [{ name: 'a', type: 'string' }, { name: 'A', type: 'string' }] }))).toEqual([]);
  expect(await problems(script(' \n\t'))).toEqual([['code', 'Write the code']]);
  expect(await problems({ id: newId('step'), type: 'runScript', inputs: {} })).toEqual([['code', 'Write the code']]);
  expect(await problems(script('1', { secretNames: ['KEY', 'key', 'OTHER'] }))).toEqual([['secretNames.1', expect.stringContaining('no secret “key”')], ['secretNames.2', expect.stringContaining('no secret “OTHER”')]]);
  expect(await problems(script('1', { outputs: [{ name: 'a', type: 'string' }, { name: 'b', type: 'string' }, { name: 'a', type: 'list' }] }))).toEqual([['outputs.2', expect.stringContaining('two outputs with the name “a”')]]);
});

it('a secret that is deleted: the running version says so, the draft can not be published until it is back', async () => {
  const o = await office();
  const { id: secret } = await o.must('ada', 'POST', `${o.inBase}/secrets`, { name: 'KEY', value: 'invented-value' });
  const id = await o.automation({ type: 'recordCreated', tableId: o.tasks }, [script('1', { secretNames: ['KEY'] })]);
  expect(await o.read(id)).toMatchObject({ problems: [], liveProblems: 0 });
  await o.must('ada', 'DELETE', `${o.inBase}/secrets/${secret}`);
  expect(await o.read(id)).toMatchObject({ state: 'on', problems: [{ path: ['secretNames', 0] }], liveProblems: 1 });
  await refused(o.send('ada', 'POST', `${o.all}/${id}/publish`, {}), 'invalidValue', /no secret “KEY”/);
  const { id: again } = await o.must('ada', 'POST', `${o.inBase}/secrets`, { name: 'KEY', value: 'invented-value' });
  // It is another secret, which this script was never allowed to use.
  await refused(o.send('ada', 'POST', `${o.all}/${id}/publish`, {}), 'invalidValue', /may not use the secret “KEY” yet/);
  await o.must('ada', 'POST', `${o.inBase}/secrets/${again}/allow`, { automations: [{ id, revision: 1 }] });
  expect(await o.read(id)).toMatchObject({ problems: [], liveProblems: 0 });
  await o.must('ada', 'POST', `${o.all}/${id}/publish`, {});
});

it('a script uses what its code names: surely by ID, maybe by name in quotes', async () => {
  const o = await office();
  await o.person('carl', 'creator');
  const quoted = (await o.must('ada', 'POST', `${o.inBase}/tables/${o.tasks}/fields`, { name: "Ada's \\ \"x\"", type: 'text', options: {} })).id;
  const view = (await o.must('ada', 'POST', `${o.inBase}/tables/${o.tasks}/views`, { name: 'Late ones', config: { type: 'grid', filter: null, sort: [], fields: [], color: null, group: [], rowHeight: 'short' } })).id;
  const code = `const t = base.getTable('Tasks'); t.getView(\`Late ones\`); r.getCellValue("Notes"); r.getCellValue('${o.hours}'); r.getCellValue('Ada\\'s \\\\ "x"'); // Status 'Entry '`;
  const id = await o.automation({ type: 'schedule', schedule: { every: 'hours', step: 1, start: '2027-01-01T08:00:00.000Z' }, missed: 'skip' }, [script(code)], 'Reader');
  const uses = async (what: string, who = 'ada') => (await o.must(who, 'GET', `${o.inBase}/uses?id=${what}`)).warnings;
  const maybe = [expect.stringMatching(/^The automation “Reader” may use this: its name stands in a script/)];
  expect(await uses(o.hours)).toEqual([expect.stringMatching(/^The automation “Reader” uses this\./)]);
  for (const what of [o.notes, view, quoted]) expect(await uses(what), what).toEqual(maybe);
  // Without quotes or as a part of another text it is no name.
  for (const what of [o.status, o.entry, o.log]) expect(await uses(what), what).toEqual([]);
  // The table: the ID of one of its fields is in there, and that is said once.
  expect(await uses(o.tasks)).toEqual([expect.stringMatching(/“Reader” uses this/)]);
  expect(await uses(o.notes, 'carl')).toEqual(['Something that you can’t see uses this, or may use it.']);

  // Renaming harms only those who go by the name.
  const field = (fieldId: string, change: object) => o.must('ada', 'PATCH', `${o.inBase}/tables/${o.tasks}/fields/${fieldId}`, { field: change, dryRun: true });
  expect((await field(o.notes, { name: 'Remarks' })).warnings).toEqual([expect.stringMatching(/“Reader” may use this: the old name stands in a script/)]);
  expect((await field(o.hours, { name: 'Time' })).warnings).toEqual([]);
  expect((await field(o.notes, { description: 'x' })).warnings).toEqual([]);
  expect((await field(o.notes, { type: 'longText', options: { rich: false } })).warnings).toEqual([expect.stringMatching(/may use this: its name/)]);
  expect((await o.must('ada', 'PATCH', `${o.inBase}/tables/${o.tasks}`, { name: 'Jobs' })).warnings).toEqual([expect.stringMatching(/the old name/)]);
  await o.must('ada', 'POST', `${o.all}/${id}/state`, { on: false });
  // It would fail as soon as somebody switches it on again. The list of dependencies has it too.
  expect(await uses(o.notes)).toEqual(maybe);
  expect(await uses(o.hours)).toEqual([expect.stringMatching(/“Reader” uses this in a draft, or while switched off/)]);
});
