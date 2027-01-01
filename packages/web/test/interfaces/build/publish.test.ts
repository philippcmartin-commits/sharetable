import { describe, expect, it } from 'vitest';
import type { DashboardItem, PageConfig, PageSummary } from '@toastable/shared';
import { changesFor } from '../../../src/interfaces/build/publish/changes.ts';
import { givenBy, givenWords, givesChanges, overviewWords } from '../../../src/interfaces/build/publish/given.ts';
import { base, chart, dashboard, listPage, number, source, text, when } from './invented.ts';

const words = (config: PageConfig): string[] => givenBy(config).flatMap((given) => givenWords(given, base));
const form = (fields: object[]): PageConfig => ({ type: 'form', description: '', tableId: 'jobs', title: '', intro: '', thanks: '', sendLabel: '', again: true, mayPrefill: false,
  fields: fields.map((one) => ({ asked: true, linkChoices: null, ...one })) }) as unknown as PageConfig;

describe('what a page hands out', () => {
  it('says fields, records and what can be done', () => {
    expect(words(listPage(source(['title', { fieldId: 'state', editable: true }, { fieldId: 'client', editable: true, linkChoices: when('name') }], { filter: when('hours'), allowCreate: true,
      allowComments: true })))).toEqual([
      'They see Title, State and Client of the records that fit the conditions.',
      'Hours isn\'t shown, but it is used for the conditions. Somebody could find out something about it from that.',
      'They can change State and Client.', 'They see the names of linked records in Clients.', 'They can find and choose the records of Clients that this page offers.',
      'They can add records and read and write comments.',
    ]);
  });
  it('one place without conditions is enough to show all records', () => {
    const page = dashboard(text('Hello'), chart(source(['title', 'state'], { filter: when('state') })), number('Budget', source([{ fieldId: 'budget', shown: false }]), 'budget'));
    expect(givenBy(page)).toHaveLength(1);
    expect(words(page)).toEqual(['They see Title and State of all records.', 'Budget isn\'t shown, but it is used for the numbers. Somebody could find out something about it from that.']);
  });
  it('a number alone shows no record', () => { expect(words(dashboard(number('Jobs', source([]))))).toEqual(['They see numbers about all records, but no record itself.']); });
  it('a form takes in and shows nothing, and says what it writes by itself', () => {
    expect(words(form([{ fieldId: 'title' }, { fieldId: 'state', asked: false,
      defaultValue: 'selNew' }]))).toEqual(['They can send in new records with Title. They see none of the records that are there.', 'The form fills in State by itself.']);
  });
  it('buttons, because they start something', () => {
    const page = listPage(source(['title']), { buttons: [{ id: 'a', label: 'Send it', automationId: 'wfl' }, { id: 'b', label: 'Done', automationId: 'wfl' }] });
    expect(words(page)).toEqual(['They see Title of all records.', 'They can press “Send it” and “Done”. Each starts an automation with the record.']);
    expect(givesChanges(page)).toBe(true);
  });
  it('what a button writes, and that it deletes', () => {
    const page = listPage(source(['title', { fieldId: 'state', shown: false }]), { buttons: [
      { id: 'a', label: 'Finish', set: [{ fieldId: 'state', to: { is: 'value', value: 'selDone' } }] }, { id: 'b', label: 'Drop', removes: true }] });
    expect(words(page).join(' ')).toContain('They can press “Finish”. It writes what is set here into State, also if they can\'t change that otherwise.');
    expect(words(page).join(' ')).toContain('They can delete the record with “Drop”, if their role allows that.');
    for (const button of page.buttons) expect(givesChanges(listPage(source(['title']), { buttons: [button] }))).toBe(true);
    expect(givesChanges(listPage(source(['title']), { buttons: [{ id: 'c', label: 'Copy', copiesLink: true }] }))).toBe(false);
  });
  it('an overview: its text, and the ways to pages that are open', () => {
    const page = { type: 'overview', description: '', text: 'Hello', pageIds: ['a', 'b'] } as unknown as Extract<PageConfig, { type: 'overview' }>;
    const pages = [{ id: 'a', name: 'Jobs', building: { isPublished: true } }, { id: 'b', name: 'Closed', building: { isPublished: false } }, { id: 'c', name: 'Else' }] as unknown as PageSummary[];
    expect(overviewWords(page, pages)).toEqual(['They see the text of the page.', 'It leads them to Jobs.']);
  });
  it('knows whether anything can be changed at all', () => {
    expect([givesChanges(listPage(source(['title']))), givesChanges(listPage(source(['title'], { allowDelete: true }))), givesChanges(listPage(source([{ fieldId: 'title',
      editable: true }])))]).toEqual([false, true, true]);
  });
});

describe('what publishing changes', () => {
  const before = listPage(source(['title', 'notes'], { filter: when('title') }));
  it('the order of a dashboard is no change of what stands in its lists', () => {
    const list = (title: string, more: object): DashboardItem => ({ ...chart(source(['title', 'notes'], more)), title });
    const [one, two] = [list('One', { rows: [['title', 'notes']], filter: when('title') }), list('Two', {})];
    const elsewhere = 'In an open record the fields stand in another place.';
    expect(changesFor(dashboard(one, two), dashboard(two, one), base)).toEqual(['Something else is different, such as the order, a text or a chart.']);
    expect(changesFor(dashboard(one, two), dashboard(list('Two', { rows: [['notes', 'title']] }), one), base)).toEqual([elsewhere]);
    expect(changesFor(dashboard(one, two), dashboard(two, list('One', { filter: when('title') })), base)).toEqual([elsewhere]);
  });
  it('nothing', () => { expect(changesFor(before, structuredClone(before), base)).toEqual([]); });
  it('more to see and to do comes first', () => {
    expect(changesFor(before, listPage(source(['title', { fieldId: 'budget', editable: true }], { allowDelete: true })), base)).toEqual([
      'They see more of Jobs: Budget.', 'They see all records of Jobs and not only some.', 'Now they can change Budget.', 'They don\'t see Notes any more.', 'Now they can delete records in Jobs.',
        'Other conditions decide which records are there.',
    ]);
  });
  it('less', () => {
    expect(changesFor(listPage(source(['title'], { allowComments: true })), listPage(source(['title'], { filter: when('title') })), base))
      .toEqual(['Only records of Jobs that fit the conditions are left.', 'They can\'t write comments in Jobs any more.', 'Other conditions decide which records are there.']);
  });
  it('other conditions with the same fields are told, though the page hands out the same', () => {
    expect(changesFor(before, listPage(source(['title', 'notes'], { filter: when('title', 'isEmpty') })), base)).toEqual(['Other conditions decide which records are there.']);
  });
  it('which records a link field offers, and what a form writes by itself', () => {
    const offers = (operator: string) => listPage(source([{ fieldId: 'client', editable: true, linkChoices: when('name', operator) }]));
    expect(changesFor(offers('isEmpty'), offers('isNotEmpty'), base)).toEqual(['Other records can be chosen in Client.']);
    const writes = (...fields: object[]) => form([{ fieldId: 'title' }, ...fields.map((one) => ({ asked: false, ...one }))]);
    const [fresh, done] = [writes({ fieldId: 'state', defaultValue: 'selNew' }), writes({ fieldId: 'state', defaultValue: 'selDone' })];
    expect(changesFor(fresh, done, base)).toEqual(['The form fills in something else for State.']);
    expect(changesFor(writes(), done, base)).toEqual(['The form also fills in State by itself.']);
    expect(changesFor(done, writes(), base)).toEqual(['The form doesn\'t fill in State by itself any more.']);
  });
  it('another table, and items of a dashboard', () => {
    expect(changesFor(dashboard(number('Jobs', source([])), text('Old')), dashboard(number('Jobs', source([])), number('Clients', source([], {}, 'clients'))), base))
      .toEqual(['The page now shows something of Clients.', 'New on the dashboard: Clients.', 'Not on the dashboard any more: Old.']);
  });
  it('buttons, and at least something if only the order is another one', () => {
    const buttons = [{ id: 'a', label: 'Send', automationId: 'wfl' }];
    expect(changesFor(before, { ...before, buttons } as PageConfig, base)).toEqual(['New button: “Send”.']);
    expect(changesFor(dashboard(text('A'), text('B')), dashboard(text('B'), text('A')), base)).toEqual(['Something else is different, such as the order, a text or a chart.']);
  });
});
