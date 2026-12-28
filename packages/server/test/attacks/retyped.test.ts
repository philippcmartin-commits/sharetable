import { describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import { list, source, studio, when } from '../pages/studio.ts';
import { ask, house, when as whenIn } from '../forms/house.ts';

/** A text field that keeps records out by "is not" becomes a select field. The values stay the same to the eye. */
const toSelect = { acceptLoss: true, field: { type: 'singleSelect', options: { options: [] } } };

/** Tasks with a stage, one of them internal. Cleo builds, Vic only reads. */
const prepare = async () => {
  const s = await studio();
  const [pub, internal] = ['public', 'internal'].map((name) => ({ id: newId('option'), name, color: 'blue' }));
  const stage = await s.field(s.tasks, 'Stage', 'singleSelect', { options: [pub, internal] });
  const { options } = JSON.parse(String(s.db.prepare('SELECT options FROM fields WHERE id = ?').get(stage)?.['options'])) as { options: { id: string; name: string }[] };
  const idOf = (name: string) => options.find((one) => one.name === name)?.id as string;
  await s.add(s.tasks, { [s.name]: 'Open one', [stage]: idOf('public') });
  await s.add(s.tasks, { [s.name]: 'SECRET one', [stage]: idOf('internal') });
  await s.person('cleo', null); await s.role('cleo', 'base', s.base, 'creator');
  await s.person('vic', null); await s.role('vic', 'base', s.base, 'viewer');
  return { s, stage, idOf };
};

describe('a text field that keeps records out becomes a select field', () => {
  it('a page shows its readers no more than before', async () => {
    const s = await studio();
    const stage = await s.field(s.tasks, 'Stage', 'text');
    await s.add(s.tasks, { [s.name]: 'Open one', [stage]: 'public' });
    await s.add(s.tasks, { [s.name]: 'SECRET one', [stage]: 'internal' });
    await s.person('cleo', null); await s.role('cleo', 'base', s.base, 'creator');
    const page = await s.page(list(source(s.tasks, [s.name, { fieldId: stage as never, shown: false }], { filter: when(stage as never, 'isNot', 'internal') })));
    const seen = async () => JSON.stringify((await s.send('guest', 'POST', `${s.records(s.tasks)}/query?page=${page}`, {})).body);
    expect(await seen()).toContain('Open one');
    expect(await seen()).not.toContain('SECRET');
    const reply = await s.send('cleo', 'PATCH', `${s.inBase}/tables/${s.tasks}/fields/${stage}`, toSelect);
    expect(reply.status).toBe(200);
    // Whether the person who does it is told that a page depends on it.
    expect(await seen()).not.toContain('SECRET');
  });
  it('a form by link offers strangers no more than before', async () => {
    const h = await house();
    await h.makeProject('Open project', 'public');
    await h.makeProject('SECRET project', 'internal');
    const id = await h.form('view', [ask(h.name), ask(h.project, { linkChoices: whenIn(h.stage, 'isNot', 'internal') })]);
    const { secret } = await h.publish(id);
    const offered = async () => (await h.search(secret, h.project, 'project')).text;
    expect(await offered()).toContain('Open project');
    expect(await offered()).not.toContain('SECRET');
    expect((await h.send('ada', 'PATCH', `${h.inBase}/tables/${h.projects}/fields/${h.stage}`, toSelect)).status).toBe(200);
    expect(await offered()).not.toContain('SECRET');
  });
  it('a rule for records opens nothing', async () => {
    const s = await studio();
    const stage = await s.field(s.tasks, 'Stage', 'text');
    await s.add(s.tasks, { [s.name]: 'Open one', [stage]: 'public' });
    await s.add(s.tasks, { [s.name]: 'SECRET one', [stage]: 'internal' });
    await s.person('vic', null); await s.role('vic', 'base', s.base, 'viewer');
    await s.recordRule('vic', s.tasks, when(stage as never, 'isNot', 'internal') as never);
    const seen = async () => JSON.stringify((await s.send('vic', 'POST', `${s.records(s.tasks)}/query`, {})).body);
    expect(await seen()).toContain('Open one');
    expect(await seen()).not.toContain('SECRET');
    const reply = await s.send('ada', 'PATCH', `${s.inBase}/tables/${s.tasks}/fields/${stage}`, toSelect);
    expect([reply.status, (await seen()).includes('SECRET')]).toEqual([reply.status, false]);
    expect.soft(reply.status).toBe(200);
  });
});

describe('a select field that keeps records out becomes a text field, or loses the option', () => {
  const toText = { acceptLoss: true, field: { type: 'text', options: {} } };
  it('a page shows its readers no more than before, as text', async () => {
    const { s, stage, idOf } = await prepare();
    const page = await s.page(list(source(s.tasks, [s.name, { fieldId: stage as never, shown: false }], { filter: when(stage as never, 'isNot', idOf('internal')) })));
    const seen = async () => JSON.stringify((await s.send('guest', 'POST', `${s.records(s.tasks)}/query?page=${page}`, {})).body);
    expect(await seen()).toContain('Open one');
    expect(await seen()).not.toContain('SECRET');
    expect((await s.send('cleo', 'PATCH', `${s.inBase}/tables/${s.tasks}/fields/${stage}`, toText)).status).toBe(200);
    expect(await seen()).not.toContain('SECRET');
  });
  it.each(['ada', 'cleo'])('a rule for records opens nothing, changed by %s', async (who) => {
    const { s, stage, idOf } = await prepare();
    await s.recordRule('vic', s.tasks, when(stage as never, 'isNot', idOf('internal')) as never);
    const seen = async () => JSON.stringify((await s.send('vic', 'POST', `${s.records(s.tasks)}/query`, {})).body);
    expect(await seen()).toContain('Open one');
    expect(await seen()).not.toContain('SECRET');
    const reply = await s.send(who, 'PATCH', `${s.inBase}/tables/${s.tasks}/fields/${stage}`, toText);
    expect([reply.status, JSON.stringify(reply.body), (await seen()).includes('SECRET')]).toEqual([reply.status, JSON.stringify(reply.body), false]);
    expect.soft([who, reply.status]).toEqual([who, who === 'ada' ? 200 : 403]);
  });
});

describe('other values that a field can lose', () => {
  it.each(['isNot', 'isNoneOf'] as const)('a removed option opens no records: %s', async (operator) => {
    const { s, stage, idOf } = await prepare();
    await s.recordRule('vic', s.tasks, when(stage as never, operator, (operator === 'isNot' ? idOf('internal') : [idOf('internal')]) as never) as never);
    const seen = async () => JSON.stringify((await s.send('vic', 'POST', `${s.records(s.tasks)}/query`, {})).body);
    expect(await seen()).toContain('Open one');
    const { status, body } = await s.send('ada', 'PATCH', `${s.inBase}/tables/${s.tasks}/fields/${stage}`, { acceptLoss: true, field: { type: 'singleSelect', options: { options: [{ id: idOf('public'), name: 'public', color: 'blue' }] } } });
    expect(status).toBe(200);
    expect(JSON.stringify((body as { warnings: string[] }).warnings)).toContain('An access rule filters by this field');
    expect(await seen()).not.toContain('SECRET');
  });
  it('a person who becomes text opens no records, and the builder of the page is told', async () => {
    const s = await studio();
    await s.person('cleo', null); await s.role('cleo', 'base', s.base, 'creator');
    const owner = await s.field(s.tasks, 'Owner', 'singleUser');
    await s.add(s.tasks, { [s.name]: 'Open one' });
    await s.add(s.tasks, { [s.name]: 'SECRET one', [owner]: s.people.get('cleo') });
    const page = await s.page(list(source(s.tasks, [s.name, { fieldId: owner as never, shown: false }], { filter: when(owner as never, 'isNot', s.people.get('cleo') as never) })));
    const seen = async () => JSON.stringify((await s.send('guest', 'POST', `${s.records(s.tasks)}/query?page=${page}`, {})).body);
    expect(await seen()).toContain('Open one');
    const { body } = await s.send('ada', 'PATCH', `${s.inBase}/tables/${s.tasks}/fields/${owner}`, { acceptLoss: true, field: { type: 'text', options: {} } });
    expect(JSON.stringify(body)).toContain('A page filters by this field');
    expect(await seen()).not.toContain('SECRET');
    expect(JSON.stringify((await s.send('ada', 'GET', `${s.inPortal}/pages/${page}/draft`)).body)).toContain('made for another kind of field');
  });
});

describe('a Creator who sees only some records', () => {
  it.each([['is not, to select', 'isNot', toSelect]] as const)('opens none of the others on a page: %s', async (_, operator, change) => {
    const s = await studio();
    const stage = await s.field(s.tasks, 'Stage', 'text');
    await s.add(s.tasks, { [s.name]: 'Open one', [stage]: 'public' });
    await s.add(s.tasks, { [s.name]: 'SECRET one', [stage]: 'internal' });
    const page = await s.page(list(source(s.tasks, [s.name, { fieldId: stage as never, shown: false }], { filter: when(stage as never, operator, 'internal') })));
    await s.person('cleo', null); await s.role('cleo', 'base', s.base, 'creator');
    await s.recordRule('cleo', s.tasks, when(s.name, 'contains', 'Open') as never);
    const seen = async (who: string) => JSON.stringify((await s.send(who, 'POST', `${s.records(s.tasks)}/query?page=${page}`, {})).body);
    expect(await seen('guest')).not.toContain('SECRET');
    const reply = await s.send('cleo', 'PATCH', `${s.inBase}/tables/${s.tasks}/fields/${stage}`, change);
    expect(reply.status).toBe(403);
    expect(await seen('cleo')).not.toContain('SECRET');
    expect(await seen('guest')).not.toContain('SECRET');
  });
});
