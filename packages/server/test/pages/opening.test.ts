import { beforeAll, describe, expect, it } from 'vitest';
import { newId } from '@toastable/shared';
import type { Id } from '@toastable/shared';
import { refused } from '../automationApi/office.ts';
import { create as step, from } from '../automations/running.ts';
import { list, source, studio, when } from './studio.ts';
import type { Studio } from './studio.ts';

let o: Studio;
let [house, tower]: Id<'record'>[] = [];
let secret: Id<'field'>;
beforeAll(async () => {
  o = await studio();
  secret = await o.field(o.tasks, 'Code', 'text');
  [house, tower] = [await o.add(o.tasks, { [o.name]: 'House & Co', [secret]: 'x7' }), await o.add(o.tasks, {})];
}, 60_000);
const opens = (formula: string, id = 'look') => ({ id, label: 'Look', address: { formula, timeZone: 'Europe/Berlin' } });
const SEARCH = '"https://maps.example/?q=" & ENCODE_URL_COMPONENT({name})';
const fields = () => [o.name, { fieldId: secret, shown: false }];
const config = (...buttons: object[]) => list(source(o.tasks, fields()), { buttons });
const asked = async (page: string, record = house, who = 'guest') => (await o.send(who, 'GET', `${o.records(o.tasks)}/${record}?page=${page}`)).body;

describe('a button of a page that opens an address', () => {
  it('has one for each record, in the list and in the record, and tells nobody how it is worked out', async () => {
    const page = await o.page(config(opens(SEARCH), opens('IF({Name}, "https://code.example/" & {Code}, "")', 'code')));
    const { records } = await o.must('guest', 'POST', `${o.records(o.tasks)}/query?page=${page}`, {});
    expect(records.map((one: { buttons: object }) => one.buttons)).toEqual([
      { look: 'https://maps.example/?q=House%20%26%20Co', code: 'https://code.example/x7' }, { look: 'https://maps.example/?q=', code: null },
    ]);
    expect((await asked(page)).buttons).toEqual(records[0].buttons);
    const read = await o.read(page);
    expect(read.config).toMatchObject({ buttons: [{ id: 'look', label: 'Look', address: { formula: '' } }, { id: 'code' }] });
    expect(JSON.stringify(read)).not.toMatch(/maps\.example|ENCODE|Code/);
    expect((await o.must('ada', 'GET', `${o.records(o.tasks)}/${house}`)).buttons).toBeUndefined();
  });
  it('says so where the formula gives no address, and never sends one that could do something else', async () => {
    const page = await o.page(config(opens('"javascript:" & {Name}'), opens('"example.com"', 'plain')));
    const { look, plain } = (await asked(page)).buttons;
    for (const one of [look, plain]) expect(one).toMatchObject({ error: 'ERROR', message: expect.stringContaining('no address that a button can open') });
  });
  it('goes on with another name of the field, and is gone for readers without it', async () => {
    const town = await o.field(o.tasks, 'Town', 'text');
    const page = await o.page(list(source(o.tasks, [o.name, town]), { buttons: [opens('"https://example.com/" & {town}')] }));
    const formula = async () => (await o.readDraft(page)).config as unknown as { buttons: { address: { formula: string } }[] };
    expect((await formula()).buttons[0]?.address.formula).toBe('"https://example.com/" & {Town}');
    await o.must('ada', 'PATCH', `${o.inBase}/tables/${o.tasks}/fields/${town}`, { field: { name: 'City', type: 'text', options: {} } });
    expect((await formula()).buttons[0]?.address.formula).toBe('"https://example.com/" & {City}');
    await o.remove(o.tasks, town);
    expect((await o.read(page)).config).toMatchObject({ buttons: [] });
    expect((await asked(page)).buttons).toBeUndefined();
    expect((await o.readDraft(page)).problems.map(({ path }) => path.slice(0, 4))).toContainEqual(['buttons', 0, 'address', 'formula']);
  });
  it('is kept while somebody still writes it, and published only when it works', async () => {
    const wrong = async (formula: string) => { const made = await o.draft(config(opens(formula))); return { made, problem: made.problems[0] }; };
    expect((await wrong('"https://example.com')).problem?.path.slice(0, 4)).toEqual(['buttons', 0, 'address', 'formula']);
    expect((await wrong('{Nothing}')).problem).toMatchObject({ path: ['buttons', 0, 'address', 'formula', 0], message: 'There is no field with this name' });
    expect((await wrong('LEN({Name})')).problem?.message).toBe('The formula of a button has to give a text with an address');
    expect((await wrong('"https://x.example/" & LAST_MODIFIED_TIME({Name})')).problem?.message).toContain('when single fields were changed');
    const { made, problem } = await wrong(`{Name} & {${o.notes}}`);
    expect(problem).toMatchObject({ path: ['buttons', 0, 'address', 'formula', 9], message: 'The address uses a field that is not in the list of fields of the page' });
    expect((await o.publish(made)).status).toBe(422);
  });
  it('opens nothing in a draft, where nobody has decided to show more than the person has', async () => {
    const { id } = await o.draft(config(opens(SEARCH)));
    const { body } = await o.send('ada', 'GET', `${o.records(o.tasks)}/${house}?page=${id}&draft=1`);
    expect([body.id, body.buttons]).toEqual([house, undefined]);
  });
  it('is for no automation, and asks for no right to change records', async () => {
    const page = await o.page(config(opens(SEARCH)));
    await refused(o.send('guest', 'POST', `${o.at(page)}/buttons/look/${house}`), 'conflict', 'opens something and starts nothing');
    await o.role('guest', 'interface', o.portal, 'viewer');
    expect((await asked(page)).buttons.look).toContain('maps.example');
  });
  it('is a use of its fields, and stays in a copy of the page', async () => {
    const page = await o.page(config(opens('"https://example.com/" & {Code}')), 'Codes');
    const { usedBy } = await o.must('ada', 'GET', `${o.inBase}/fields/${secret}/dependencies`);
    expect(JSON.stringify(usedBy)).toContain('"button"');
    const { id } = await o.must('ada', 'POST', `${o.at(page)}/copy`);
    expect((await o.readDraft(id)).config).toMatchObject({ buttons: [{ address: { formula: '"https://example.com/" & {Code}' } }] });
  });
});
describe('a button of a page that opens another page', () => {
  it('is there as long as that page is', async () => {
    const other = await o.page({ type: 'record', source: source(o.tasks, [o.name]), buttons: [] }, 'One task');
    const page = await o.page(config({ id: 'go', label: 'Open', pageId: other }));
    expect((await o.read(page)).config).toMatchObject({ buttons: [{ id: 'go', pageId: other }] });
    await refused(o.send('guest', 'POST', `${o.at(page)}/buttons/go/${house}`), 'conflict', 'starts nothing');
    await o.must('ada', 'DELETE', `${o.at(other)}/publish`);
    expect((await o.read(page)).config).toMatchObject({ buttons: [] });
    await o.must('ada', 'DELETE', o.at(other));
    expect((await o.readDraft(page)).problems).toEqual([{ path: ['buttons', 0, 'pageId'], message: 'This page was deleted' }]);
  });
  it('takes a page of this interface only, and does one thing', async () => {
    const made = (button: object) => o.send('ada', 'POST', `${o.inPortal}/pages`, { name: 'Page', draft: config(button) });
    await refused(made({ id: 'go', label: 'Open', pageId: newId('page') }), 'invalidValue', 'does not exist');
    for (const both of [{ id: 'go', label: 'Open' }, { ...opens(SEARCH), pageId: newId('page') }]) expect((await made(both)).body.error.message).toContain('only one of these');
  });
});
it('buttons that start automations are as before', async () => {
  const automationId = await o.automation({ type: 'buttonClicked', tableId: o.tasks }, [step(o.log, { [o.entry]: from('trigger', 'id') })]);
  const page = await o.page(list(source(o.tasks, [o.name], { filter: when(o.name, 'isEmpty') }), { buttons: [{ id: 'go', label: 'Go', automationId }] }));
  expect((await o.read(page)).config).toMatchObject({ buttons: [{ id: 'go', label: 'Go', automationId }] });
  expect((await o.send('guest', 'POST', `${o.at(page)}/buttons/go/${tower}`)).status).toBe(200);
  await o.settled();
});
