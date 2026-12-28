import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import { SECRET_WORD, ask, house, when } from './house.ts';
import type { House, Kind } from './house.ts';

/** Everything that comes in by link is written by somebody nobody knows. */
let h: House;
beforeAll(async () => { h = await house(); }, 60_000);

describe.each<Kind>(['view', 'page'])('a stranger with a link to a %s', (kind) => {
  it('learns only what is asked', async () => {
    const [offered, other] = [await h.makeProject('Harbour', 'open'), await h.makeProject('Lighthouse', 'shut')];
    const form = await h.form(kind, [
      ask(h.name, { label: 'Your name' }), ask(h.notes, { asked: false, defaultValue: 'Came by link' }), ask(h.owner), ask(h.project, { label: 'Where', linkChoices: when(h.stage, 'is', 'open'), defaultValue: [offered, other] }),
      ask(h.hours, { showIf: { match: 'all', items: [...when(h.notes, 'contains', 'link').items, ...when(h.name, 'isNotEmpty').items, ...when(h.project, 'hasNoneOf', [other]).items] } }),
    ], { title: 'Hello' });
    const { secret } = await h.publish(form, { name: 'Private name of the link' });
    const look = await h.open(secret);
    expect(look.body).toEqual({
      title: 'Hello', intro: '', thanks: '', sendLabel: '', again: true, mayPrefill: false, timeZone: 'Europe/Berlin', files: { mostBytes: 0, most: 0 }, startedAt: expect.any(String), waitSeconds: 3,
      questions: [
        { fieldId: h.name, required: false, help: '', showIf: null, label: 'Your name', hasChoices: false, field: { id: h.name, name: 'Your name', type: 'text', options: {} } },
        { fieldId: h.project, required: false, help: '', showIf: null, label: 'Where', hasChoices: true, field: { id: h.project, name: 'Where', type: 'link', options: { single: false } }, defaultValue: [{ id: offered, name: 'Harbour' }] },
        { fieldId: h.hours, required: false, help: '', showIf: when(h.name, 'isNotEmpty'), hasChoices: false, field: { id: h.hours, name: 'Hours', type: 'number', options: { precision: 1, allowNegative: true } } },
      ],
    });
    const texts = [look, await h.search(secret, h.project, 'ho'), await h.search(secret, h.project, 'har'), await h.fill(secret, { [h.name]: 'Me' }), await h.fill(secret, { [h.hours]: 'x', [h.name]: 'Me' })].map((reply) => reply.text).join('\n');
    const hidden = [SECRET_WORD, 'Private name', 'Came by link', 'Lighthouse', 'Studio', 'Tasks', h.tasks, h.base, h.projects, h.stage, h.notes, h.owner, form, other];
    for (const word of hidden) expect(texts).not.toContain(word);
    // As words of their own, because a random ID can have such short ones in it.
    for (const word of [/\bAda\b/, /\bWork/]) expect(texts).not.toMatch(word);
  });
  it('gets a thank you and nothing about the record', async () => {
    const { secret } = await h.publish(await h.form(kind, [ask(h.name), ask(h.notes, { asked: false, defaultValue: 'x' })]));
    const reply = await h.fill(secret, { [h.name]: 'Me' });
    expect([reply.status, reply.body]).toEqual([200, { recordId: null }]);
    expect(h.cells().at(-1)).toMatchObject({ [h.name]: 'Me', [h.notes]: 'x' });
  });
  it('chooses only records that the builder offers at this moment', async () => {
    const [open, shut] = [await h.makeProject('Quay north', 'open'), await h.makeProject('Quay south', 'shut')];
    const { secret } = await h.publish(await h.form(kind, [ask(h.project, { linkChoices: when(h.stage, 'is', 'open') })]));
    expect((await h.search(secret, h.project, 'quay')).body).toEqual({ choices: [{ id: open, name: 'Quay north' }], more: false });
    expect((await h.fill(secret, { [h.project]: [open] })).status).toBe(200);
    const no = await h.fill(secret, { [h.project]: [shut] });
    expect(no.body.error).toEqual({ code: 'notFound', message: expect.any(String), path: ['values', h.project] });
    // Another record, one of another table, and one that isn't there.
    for (const id of [await h.add(h.tasks, { [h.name]: 'A task' }), newId('record')]) expect((await h.fill(secret, { [h.project]: [id] })).body).toEqual(no.body);
    await h.must('ada', 'PATCH', `${h.inBase}/tables/${h.projects}/records`, { records: [{ id: open, fields: { [h.stage]: 'shut' } }] });
    expect((await h.fill(secret, { [h.project]: [open] })).body).toEqual(no.body);
    expect((await h.search(secret, h.project, 'quay')).body).toEqual({ choices: [], more: false });
  });
  it('gets at most twenty names for one search', async () => {
    await h.must('ada', 'POST', `${h.inBase}/tables/${h.projects}/records`, { records: Array.from({ length: 21 }, (_, index) => ({ fields: { [h.title]: `Pier ${index}`, [h.stage]: `many ${kind}` } })) });
    const { secret } = await h.publish(await h.form(kind, [ask(h.name), ask(h.project, { linkChoices: when(h.stage, 'is', `many ${kind}`) })]));
    const { choices, more } = (await h.search(secret, h.project, 'pier')).body;
    expect([choices.length, more]).toEqual([20, true]);
    expect((await h.search(secret, h.project, 'p')).code).toBe('invalidRequest');
    // A question without choices, and one that isn't there.
    const [text, none] = [await h.search(secret, h.name, 'pier'), await h.search(secret, newId('field'), 'pier')];
    expect([text.code, text.body]).toEqual(['notFound', none.body]);
  });
});

describe('hostile answers', () => {
  it('are refused with the question and without the value', async () => {
    const { secret } = await h.publish(await h.form('view', [ask(h.name), ask(h.notes), ask(h.hours), ask(h.status), ask(h.tags), ask(h.done), ask(h.due), ask(h.stars), ask(h.files), ask(h.project, { linkChoices: when(h.title, 'isNotEmpty') })]));
    const before = h.cells().length;
    const many = (one: unknown) => Array.from({ length: 101 }, () => one);
    const bad: [string, unknown][] = [
      [h.name, 7], [h.name, { evil: 'zzz' }], [h.name, ['zzz']], [h.name, 'zzz'.repeat(7000)], [h.notes, 'zzz'.repeat(7000)], [h.hours, 'zzz'], [h.hours, '1'], [h.hours, [1]],
      [h.status, newId('option')], [h.status, h.red], [h.status, { name: 'zzz' }], [h.status, [h.options.Open]], [h.tags, [h.red, newId('option')]], [h.tags, many(h.red)], [h.tags, h.red],
      [h.done, 'zzz'], [h.due, '2026-02-30'], [h.due, 'zzz'], [h.stars, 6], [h.stars, -1], [h.stars, 1.5], [h.files, ['zzz']], [h.files, many(newId('attachment'))], [h.files, [newId('attachment')]],
      [h.project, ['zzz']], [h.project, many(newId('record'))], [h.project, [{ id: { id: 'zzz' } }]],
    ];
    for (const [field, value] of bad) {
      const reply = await h.fill(secret, { [field]: value });
      expect(reply.body.error, JSON.stringify([field, value]).slice(0, 80)).toMatchObject({ path: ['values', field] });
      expect(reply.text).not.toMatch(/zzz|att[A-Za-z0-9]{14}|sel[A-Za-z0-9]{14}/);
    }
    expect(h.cells()).toHaveLength(before);
  });
  it('cannot put a person into the table, or say anything about a question for one', async () => {
    const { secret } = await h.publish(await h.form('view', [ask(h.name), ask(h.owner)]));
    const owner = h.gate().userId;
    const [person, nothing] = [await h.fill(secret, { [h.owner]: owner }), await h.fill(secret, { fldAAAAAAAAAAAAAA: owner })];
    expect(person.body.error).toEqual({ ...nothing.body.error, path: ['values', h.owner] });
  });
  it('with names that mean something to JavaScript, too many of them, or broken text do nothing', async () => {
    const { secret } = await h.publish(await h.form('view', [ask(h.name)]));
    const { startedAt } = (await h.open(secret)).body;
    h.clock.ms += 20_000;
    const before = h.cells().length;
    const send = (values: string) => h.post('/forms/send', `{"secret":"${secret}","key":"${randomUUID()}","startedAt":"${startedAt}","values":${values}}`);
    for (const name of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) expect((await send(`{"${name}":{"polluted":true}}`)).code, name).toMatch(/^invalid/);
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
    const flood = Object.fromEntries(Array.from({ length: 10_000 }, () => [newId('field'), 'x']));
    expect((await send(JSON.stringify(flood))).code).toBe('invalidRequest');
    // The server stops listening at the limit, so whoever is still sending may miss the answer.
    expect((await send(`{"${h.name}":"${'x'.repeat(1_100_000)}"}`).catch(() => ({ code: 'tooLarge' }))).code).toBe('tooLarge');
    // Only sending may be long.
    expect((await h.post('/forms/open', { secret, more: 'x'.repeat(9000) })).code).toBe('tooLarge');
    expect((await send('{')).status).toBe(400);
    expect((await h.post('/forms/send', { secret, key: randomUUID(), startedAt, values: {}, formLinkId: 'x' })).code).toBe('invalidRequest');
    expect(h.cells()).toHaveLength(before);
  });
});

describe('a closed link', () => {
  it('gives one answer to everything, whatever the reason', async () => {
    const form = await h.form('view', [ask(h.name), ask(h.files), ask(h.project, { linkChoices: when(h.title, 'isNotEmpty') })]);
    const later = new Date(h.clock.ms + 60_000).toISOString();
    const [off, over, full, gone, personal] = [await h.publish(form), await h.publish(form, { expiresAt: later }), await h.publish(form, { mostAnswers: 1 }), await h.publish(form), await h.publish(await h.form('view', [ask(h.name)]))];
    const starts = new Map<string, string>();
    for (const { secret } of [off, over, full, gone, personal]) starts.set(secret, (await h.open(secret)).body.startedAt);
    await h.link(form, off.id, { isOn: false });
    await h.must('ada', 'DELETE', `${h.formOf(form)}/links/${gone.id}`);
    await h.must('ada', 'PUT', `${h.table}/views/${(await h.must('ada', 'GET', `${h.inBase}/form-links`)).links.find((link: { id: string }) => link.id === personal.id).formId}`, { personal: true });
    expect((await h.fill(full.secret, {})).status).toBe(200);
    h.clock.ms += 60_000;
    const never = `sharetable_form_${'A'.repeat(43)}`;
    const answersTo = async (secret: string) => {
      const startedAt = starts.get(secret) ?? '1.x';
      return [
        await h.open(secret), await h.post('/forms/send', { secret, startedAt, key: randomUUID(), values: { [h.name]: 'x' } }), await h.post('/forms/send', { secret, startedAt, key: randomUUID(), values: { fldAAAAAAAAAAAAAA: 'x' }, trap: 'x' }),
        await h.post('/forms/choices', { secret, startedAt, fieldId: h.project, search: 'har' }), await h.upload(secret, h.files), await h.upload(secret, 'nothing'),
      ].map(({ status, text }) => [status, text]);
    };
    const expected = await answersTo(never);
    expect(new Set(expected.map(String))).toEqual(new Set([String([404, JSON.stringify({ error: { code: 'notFound', message: 'This form is closed' } })])]));
    for (const { secret } of [off, over, full, gone, personal]) expect(await answersTo(secret)).toEqual(expected);
  });
  it('takes the last answer once, also when two people send it at the same moment', async () => {
    const form = await h.form('view', [ask(h.name)]);
    const { secret } = await h.publish(form, { mostAnswers: 2 });
    await h.fill(secret, { [h.name]: 'First' });
    const before = h.cells().length;
    const { startedAt } = (await h.open(secret)).body;
    h.clock.ms += 20_000;
    const replies = await Promise.all(['A', 'B', 'C', 'D'].map((name) => h.post('/forms/send', { secret, startedAt, key: randomUUID(), values: { [h.name]: name } })));
    expect(replies.map((reply) => reply.status).sort()).toEqual([200, 404, 404, 404]);
    expect(h.cells()).toHaveLength(before + 1);
    expect(await h.links(form)).toMatchObject([{ answers: 2, problem: expect.stringContaining('all the answers') }]);
  });
  it('does not count an answer that was refused', async () => {
    const form = await h.form('view', [ask(h.name, { required: true })]);
    const { secret } = await h.publish(form, { mostAnswers: 1 });
    expect((await h.fill(secret, {})).code).toBe('invalidValue');
    expect((await h.fill(secret, { [h.name]: 'x' })).status).toBe(200);
  });
});

describe('the same key by link', () => {
  it('saves one record, also at the same moment, and is still answered when the form is full', async () => {
    const form = await h.form('view', [ask(h.name)]);
    const { secret } = await h.publish(form, { mostAnswers: 1 });
    const { startedAt } = (await h.open(secret)).body;
    h.clock.ms += 20_000;
    const [before, key] = [h.cells().length, randomUUID()];
    const send = (name: string) => h.post('/forms/send', { secret, startedAt, key, values: { [h.name]: name } });
    expect((await Promise.all([send('Me'), send('Me'), send('Me')])).map((reply) => [reply.status, reply.body])).toEqual(Array(3).fill([200, { recordId: null }]));
    expect(h.cells()).toHaveLength(before + 1);
    expect(await h.links(form)).toMatchObject([{ answers: 1 }]);
    expect((await send('Somebody else')).code).toBe('notFound');
  });
  it('from two people is no way to lose an answer silently', async () => {
    const form = await h.form('view', [ask(h.name)]);
    const [one, two] = [await h.publish(form), await h.publish(form)];
    const key = 'a'.repeat(16);
    expect((await h.fill(one.secret, { [h.name]: 'A' }, { key })).status).toBe(200);
    expect((await h.fill(one.secret, { [h.name]: 'B' }, { key })).code).toBe('idempotencyMismatch');
    const before = h.cells().length;
    expect((await h.fill(two.secret, { [h.name]: 'A' }, { key })).status).toBe(200);
    expect(h.cells()).toHaveLength(before + 1);
  });
});

it('needs the start of this very link, and the page of this server', async () => {
  const form = await h.form('view', [ask(h.name)]);
  const [one, two] = [await h.publish(form), await h.publish(form)];
  const [mine, others] = [(await h.open(one.secret)).body.startedAt as string, (await h.open(two.secret)).body.startedAt as string];
  h.clock.ms += 20_000;
  const send = (startedAt: string, headers = {}) => h.post('/forms/send', { secret: one.secret, startedAt, key: randomUUID(), values: {} }, headers);
  for (const wrong of [others, '', 'x', `${Number(mine.split('.')[0]) - 60_000}.${mine.split('.')[1]}`, mine.slice(0, -1)]) expect((await send(wrong)).body.error).toMatchObject({ code: 'invalidRequest', path: ['startedAt'] });
  expect((await send(mine, { origin: 'http://evil.example' })).code).toBe('wrongCsrfToken');
  expect((await send(mine)).status).toBe(200);
  // Days later, and when the clock of the PC was set back.
  h.clock.ms += 5 * 24 * 60 * 60_000;
  expect((await send(mine)).status).toBe(200);
  h.clock.ms -= 9 * 24 * 60 * 60_000;
  expect((await send(mine)).status).toBe(200);
});

it('the secret is in no log and in no error', async () => {
  const { secret } = await h.publish(await h.form('view', [ask(h.name)]));
  const texts = [
    await h.fill(secret, { [h.name]: 5 }), await h.fill(secret, { [h.name]: 'x' }, { trap: 'I am a robot' }), await h.post('/forms/open', { secret, extra: secret }), await h.post('/forms/open', { secret: [secret] }),
    await h.post('/forms/open', `{"secret":"${secret}`), await h.upload(secret, h.name), await h.upload(`${secret}x`, h.name),
  ].map((reply) => reply.text).join('\n');
  // The log is written when the server stops.
  await h.restart();
  const log = readFileSync(join(h.folder, 'logs', 'server.log'), 'utf8');
  expect(log).toContain('"notSaved":"trap"');
  for (const word of [secret.slice(-43), 'I am a robot']) { expect(texts).not.toContain(word); expect(log).not.toContain(word); }
  expect((await h.open(secret)).status).toBe(200);
});
