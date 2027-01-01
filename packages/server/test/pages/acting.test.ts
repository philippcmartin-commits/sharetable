import { beforeEach, describe, expect, it } from 'vitest';
import type { Id } from '@toastable/shared';
import { refused } from '../automationApi/office.ts';
import { dashboard, list, source, studio, when } from './studio.ts';
import type { Studio } from './studio.ts';

/** Buttons of a page that change a record, delete it or copy its link. */
let o: Studio;
let [house, tower]: Id<'record'>[] = [];
/** Has the page and may change records on it. The guest may only read. */
beforeEach(async () => {
  o = await studio();
  await o.person('kim', null);
  await o.role('kim', 'interface', o.portal, 'editor');
  [house, tower] = [await o.add(o.tasks, { [o.name]: 'House', [o.notes]: 'old' }), await o.add(o.tasks, { [o.name]: 'Tower', [o.notes]: 'old' })];
});
const value = (one: unknown) => ({ is: 'value', value: one });
const closes = (more: object = {}) => ({ id: 'close', label: 'Close', set: [{ fieldId: o.notes, to: value('closed') }], ...more });
const removes = (more: object = {}) => ({ id: 'drop', label: 'Drop', removes: true, ...more });
const config = (buttons: object[], fields: Parameters<typeof source>[1] = [o.name, { fieldId: o.notes, shown: false }]) => list(source(o.tasks, fields), { buttons });
const press = (page: string, { who = 'kim', button = 'close', record = house } = {}) => o.send(who, 'POST', `${o.at(page)}/buttons/${button}/${record}`);
const notes = async (record = house) => (await o.must('ada', 'GET', `${o.records(o.tasks)}/${record}`)).fields[o.notes];
const buttonsOf = async (page: string, who = 'kim') => ((await o.read(page, who)).config as unknown as { buttons: Record<string, unknown>[] }).buttons;

describe('a button that changes the record', () => {
  it('writes exactly what was published, also into a field that is neither shown nor editable there', async () => {
    const page = await o.page(config([closes()]));
    const { status, body } = await press(page);
    expect([status, body]).toEqual([200, { runId: null }]);
    expect([await notes(), await notes(tower)]).toEqual(['closed', 'old']);
    // By hand the same person still can't.
    await refused(o.send('kim', 'PATCH', `${o.records(o.tasks)}?page=${page}`, { records: [{ id: house, fields: { [o.notes]: 'mine' } }] }), 'notAllowed');
    // What somebody sends along with a click has no say.
    await o.send('kim', 'POST', `${o.at(page)}/buttons/close/${tower}`, { set: [{ fieldId: o.notes, to: value('mine') }] });
    expect([await notes(), await notes(tower)]).toEqual(['closed', 'closed']);
  });
  it('writes the moment and the person of the click, and empties', async () => {
    const [at, by] = [await o.field(o.tasks, 'At', 'dateTime', { format: 'iso', hour12: false, timeZone: 'UTC' }), await o.field(o.tasks, 'By', 'singleUser')];
    const page = await o.page(config([closes({ set: [{ fieldId: at, to: { is: 'now' } }, { fieldId: by, to: { is: 'maker' } }, { fieldId: o.notes, to: null }] })], [o.name, at, by, o.notes]));
    expect((await press(page)).status).toBe(200);
    const { fields } = await o.must('ada', 'GET', `${o.records(o.tasks)}/${house}`);
    expect([Date.parse(fields[at]), fields[by].id, fields[o.notes] ?? null]).toEqual([o.clock.ms, o.people.get('kim'), null]);
  });
  it('is not there for somebody who may only read, and refuses them', async () => {
    const page = await o.page(config([closes(), removes(), { id: 'copy', label: 'Copy', copiesLink: true }]));
    expect((await buttonsOf(page, 'guest')).map(({ id }) => id)).toEqual(['copy']);
    expect((await buttonsOf(page)).map(({ id }) => id)).toEqual(['close', 'drop', 'copy']);
    for (const button of ['close', 'drop']) expect((await press(page, { who: 'guest', button })).status).toBeGreaterThanOrEqual(400);
    expect(await notes()).toBe('old');
  });
  it('obeys a rule about the field, whether it hides it or only keeps it from being changed', async () => {
    const page = await o.page(config([closes()]));
    for (const access of ['readOnly', 'hidden'] as const) {
      await o.fieldRule('kim', o.notes, access);
      expect(await buttonsOf(page)).toEqual([]);
      expect((await press(page)).status).toBeGreaterThanOrEqual(400);
    }
    expect(await notes()).toBe('old');
  });
  it('only for records that the person sees on the page', async () => {
    const page = await o.page(list(source(o.tasks, [o.name, o.notes], { filter: when(o.name, 'is', 'House') }), { buttons: [closes()] }));
    await refused(press(page, { record: tower }), 'notFound');
    await o.recordRule('kim', o.tasks, when(o.name, 'is', 'Tower'));
    await refused(press(page), 'notFound');
    expect([await notes(), await notes(tower)]).toEqual(['old', 'old']);
  });
  it('tells readers neither what it writes nor its condition, and builders both', async () => {
    const page = await o.page(config([closes({ set: [{ fieldId: o.notes, to: value('Topsecret') }], showIf: when(o.notes, 'isNot', 'Hushhush') })]));
    expect(JSON.stringify(await o.read(page, 'kim'))).not.toMatch(/Topsecret|Hushhush/);
    expect(JSON.stringify(await o.readDraft(page))).toMatch(/Topsecret.*Hushhush/);
  });
  it('does nothing in a draft, and changes with the next publishing only', async () => {
    const { id } = await o.draft(config([closes()]));
    for (const who of ['kim', 'ada']) await refused(press(id, { who }), 'notFound');
    const page = await o.page(config([closes()]));
    await o.save(page, config([closes({ set: [{ fieldId: o.notes, to: value('later') }] })]));
    await press(page);
    expect(await notes()).toBe('closed');
  });
});

describe('a condition of a button', () => {
  it('hides it from the others and counts for whoever sends the click by hand', async () => {
    const page = await o.page(config([closes({ showIf: when(o.notes, 'is', 'old') })]));
    const hides = async () => (await o.must('kim', 'GET', `${o.records(o.tasks)}/${house}?page=${page}`)).hides;
    expect(await hides()).toEqual([]);
    expect((await press(page)).status).toBe(200);
    expect(await hides()).toEqual(['fld~close']);
    await refused(press(page), 'conflict', 'not there for this record');
  });
  it('counts for a button that deletes and for one that starts an automation', async () => {
    const automationId = await o.automation({ type: 'buttonClicked', tableId: o.tasks }, []);
    const showIf = when(o.name, 'is', 'Tower');
    const page = await o.page(config([removes({ showIf }), { id: 'go', label: 'Go', automationId, showIf }]));
    for (const button of ['drop', 'go']) await refused(press(page, { button }), 'conflict', 'not there for this record');
    expect((await press(page, { button: 'go', record: tower })).body.runId).toMatch(/^run/);
    expect((await press(page, { button: 'drop', record: tower })).status).toBe(200);
  });
});

describe('a button that deletes the record', () => {
  it('moves it to the trash, although the page doesn\'t allow deleting otherwise', async () => {
    const page = await o.page(config([removes()]));
    expect((await press(page, { button: 'drop' })).body).toEqual({ runId: null });
    await refused(o.send('ada', 'GET', `${o.records(o.tasks)}/${house}`), 'notFound');
    await refused(press(page, { button: 'drop' }), 'notFound');
    await o.restore('ada', house as string);
    expect(await notes()).toBe('old');
  });
  it('does nothing when it copies a link', async () => {
    const page = await o.page(config([{ id: 'copy', label: 'Copy', copiesLink: true }]));
    expect((await press(page, { button: 'copy' })).status).toBeGreaterThanOrEqual(400);
    expect(await notes()).toBe('old');
  });
});

describe('what a page with such buttons needs', () => {
  it('publishing them needs the same rights', async () => {
    await o.person('bo', 'creator');
    await o.fieldRule('bo', o.notes, 'readOnly');
    const made = await o.draft(config([closes()]));
    expect((await o.readDraft(made.id, 'bo')).publishRefusal).toEqual(expect.any(String));
    await refused(o.publish(made, 'bo'), 'notAllowed');
    expect((await o.publish(made)).status).toBe(200);
  });
  it('one thing for each button, each field once, and only fields that can be written', async () => {
    const save = async (button: object) => o.send('ada', 'POST', `${o.inPortal}/pages`, { name: 'Page', draft: config([button]) });
    await refused(save(closes({ removes: true })), 'invalidRequest', 'one thing');
    await refused(save({ id: 'none', label: 'None' }), 'invalidRequest', 'one thing');
    await refused(save(closes({ set: [closes().set[0], closes().set[0]] })), 'invalidRequest', 'only once');
    const linked = await o.link(o.tasks, o.log, 'Entries');
    const problems = async (button: object, ...fields: Id<'field'>[]) => (await o.draft(config([button], [o.name, o.notes, ...fields]))).problems.map(({ path }) => path.slice(0, 2));
    expect(await problems(closes({ set: [{ fieldId: linked, to: null }] }), linked)).toContainEqual(['buttons', 0]);
    expect(await problems(closes({ set: [] }))).toContainEqual(['buttons', 0]);
    expect(await problems(closes())).toEqual([]);
  });
  it('a deleted field stops the button, not the page', async () => {
    const page = await o.page(config([closes(), removes()]));
    await o.remove(o.tasks, o.notes);
    expect((await buttonsOf(page)).map(({ id }) => id)).toEqual(['drop']);
    expect((await press(page)).status).toBeGreaterThanOrEqual(400);
  });
  it('a value that no longer fits is refused and changes nothing', async () => {
    const page = await o.page(config([closes({ set: [{ fieldId: o.notes, to: value('closed') }, { fieldId: o.status, to: value('optGone0000000000') }] })], [o.name, o.notes, o.status])).catch(() => null);
    if (page !== null) { await refused(press(page), 'conflict', 'do not fit'); expect(await notes()).toBe('old'); }
  });
});

describe('a button on a dashboard', () => {
  it('leads to a page that the reader has, or to an address', async () => {
    const target = await o.page(config([]), 'Target');
    const page = await o.page(dashboard({ kind: 'button', title: 'There', pageId: target, address: '' }, { kind: 'button', title: 'Out', pageId: null, address: 'https://example.com/' }));
    expect((await o.read(page)).config).toMatchObject({ items: [{ pageId: target }, { address: 'https://example.com/' }] });
  });
  it('never carries an address that could run something', async () => {
    const made = await o.draft(dashboard({ kind: 'button', title: 'Bad', pageId: null, address: 'javascript:alert(1)' }));
    expect(made.problems.length).toBeGreaterThan(0);
    expect((await o.publish(made)).status).toBeGreaterThanOrEqual(400);
  });
});
