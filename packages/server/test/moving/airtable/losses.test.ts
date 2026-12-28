import { readFileSync } from 'node:fs';
import type { ArrivalReport, LeftOut } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { sendJson } from '../web/client.ts';
import { id, inventedBase, T } from './base.ts';
import type { FakeBase, FakeRecord } from './fake.ts';
import { allFiles, BASE, importing } from './office.ts';

const { P, K } = inventedBase(0).fields;
type Office = Awaited<ReturnType<typeof importing>>;
/** Imports a base and says what the report has about one place. */
async function moved(base: FakeBase, { extra = {}, options = {}, before }: { extra?: object; options?: { pageSize?: number }; before?: (o: Office) => void } = {}) {
  const o = await importing(base, options);
  before?.(o);
  const move = await o.over(await o.start(extra));
  expect(move).toMatchObject({ status: 'ready', problem: null });
  const report: ArrivalReport = await o.report(move.baseId!);
  const { tables } = await o.must('GET', `/bases/${move.baseId}`);
  return {
    o, report, tables, about: (where: string): LeftOut[] => report.left.filter((one) => one.where === where), counted: (what: string) => report.counts.find((one) => one.what === what),
    rows: async (name: string): Promise<any[]> => o.records(move.baseId!, tables.find((one: { name: string }) => one.name === name).id),
  };
}
const first = (base: FakeBase, table: string, index = 0): FakeRecord => base.records[table]![index]!;

describe('a file that can’t be had', () => {
  /** "short" is in three records, once together with "long". */
  const refuse = ({ airtable }: Office): void => { airtable.state.fault = ({ path }, response) => { if (path !== `/files/${id('att', 'short')}`) return false; response.writeHead(410).end(); return true; }; };
  it('is reported for every cell that has it', async () => {
    const { about, counted } = await moved(inventedBase(3), { before: refuse });
    expect(about('Projects / Files')).toEqual([expect.objectContaining({ what: 'file', how: 'missing', count: 3, why: 'Airtable does not hand it out' })]);
    expect(counted('files')).toEqual({ what: 'files', there: 4, here: 1 });
  });
  it('is still reported once the list of records has expired and the table is read again', async () => {
    const { o, about, counted } = await moved(inventedBase(3), {
      options: { pageSize: 10 },
      before(own) {
        refuse(own);
        const fault = own.airtable.state.fault!;
        let pages = 0;
        own.airtable.state.fault = (one, response) => {
          if (one.path === `/v0/${BASE}/${T.projects}` && (pages += 1) === 3) { own.airtable.lists.clear(); sendJson(response, { error: { type: 'LIST_RECORDS_ITERATOR_NOT_AVAILABLE' } }, 422); return true; }
          return fault(one, response);
        };
      },
    });
    expect(o.airtable.asked.filter(({ path, query }) => path === `/v0/${BASE}/${T.projects}` && !query.has('offset'))).toHaveLength(2);
    expect(about('Projects / Files')).toEqual([expect.objectContaining({ count: 3 })]);
    expect(counted('files')).toEqual({ what: 'files', there: 4, here: 1 });
    expect(counted('records')).toEqual({ what: 'records', there: 36, here: 36 });
  });
});

describe('line breaks in fields of one line', () => {
  it('make a plain text a long one, and are said where they get lost', async () => {
    const base = inventedBase(3);
    first(base, T.projects).fields[P('name')] = 'Two\nlines';
    first(base, T.projects, 1).fields[P('name')] = 'Three\r\nmore\nlines';
    first(base, T.projects).fields[P('phone')] = '+49 30 1\n+49 30 2';
    const { tables, rows, about } = await moved(base);
    const type = (name: string) => tables[0].fields.find((field: { name: string }) => field.name === name).type;
    expect([type('Name'), type('Phone'), type('Code')]).toEqual(['longText', 'phone', 'text']);
    const [one, two] = await rows('Projects');
    expect([one.fields.Name, two.fields.Name, one.fields.Phone]).toEqual(['Two\nlines', 'Three\r\nmore\nlines', '+49 30 1 +49 30 2']);
    expect(about('Projects / Name')).toEqual([expect.objectContaining({ what: 'field', how: 'changed', count: 1, original: JSON.stringify({ values: 2, examples: ['Two\nlines', 'Three\r\nmore\nlines'] }) })]);
    expect(about('Projects / Phone')).toEqual([expect.objectContaining({ what: 'value', how: 'changed', count: 1, original: JSON.stringify(['+49 30 1\n+49 30 2']) })]);
  });
});

describe('results that are compared', () => {
  it('are also those that show linked records, by their names', async () => {
    const base = inventedBase(90);
    const lookup = (name: string, link: string, target: string) => ({ id: id('fld', name), name, type: 'multipleLookupValues', options: { isValid: true, recordLinkFieldId: link, fieldIdInLinkedTable: target, result: { type: 'multipleRecordLinks', options: {} } } });
    const [parents, secrets, bests] = [id('fld', 'Kparents'), id('fld', 'Ksecrets'), id('fld', 'Kbests')];
    base.tables[1]!.fields.push(lookup('Kparents', K('project'), P('parent')), lookup('Ksecrets', K('project'), P('secret')), lookup('Kbests', K('project'), P('best')));
    base.records[T.tasks]!.forEach((task, index) => {
      const project = first(base, T.projects, index % 30);
      const parent = project.fields[P('parent')] as string[] | undefined;
      // As if one condition of the lookup, which Airtable doesn't tell, took none of them.
      Object.assign(task.fields, { ...(parent && index !== 2 ? { [parents]: parent } : {}), [secrets]: project.fields[P('secret')], ...(project.fields[P('best')] ? { [bests]: project.fields[P('best')] } : {}) });
    });
    const { report } = await moved(base);
    const of = (where: string) => report.compared.find((one) => one.where === where);
    expect(of('Tasks / Kparents')).toMatchObject({ records: 90, different: 1, rounded: 0, otherForm: 0, examples: [{ there: '', here: 'Project 1' }] });
    // Two records each.
    expect(of('Tasks / Kbests')).toMatchObject({ records: 90, different: 0, rounded: 0, otherForm: 0 });
    // The link itself didn't come along, so both sides have the IDs.
    expect(of('Tasks / Ksecrets')).toMatchObject({ records: 90, different: 0 });
  });
  it('are also those of records where all of them were empty', async () => {
    const base = inventedBase(3);
    const [free, two] = [id('fld', 'Rname'), id('fld', 'Rtwo')];
    base.tables[2]!.fields.push({ id: two, name: 'Two', type: 'formula', options: { isValid: true, formula: `{${free}} & "!"`, referencedFieldIds: [free], result: { type: 'singleLineText', options: {} } } });
    first(base, T.rooms).fields[two] = 'North!';
    const { report } = await moved(base);
    expect(report.compared.find(({ where }) => where === 'Rooms / Two')).toMatchObject({ records: 3, different: 2, examples: [{ there: '', here: 'South!' }, { there: '', here: 'West!' }] });
  });
});

describe('what Airtable doesn’t tell', () => {
  it('stands in the report: who made records, values from the start, the history', async () => {
    const { about } = await moved(inventedBase(3));
    expect(about('All tables')).toEqual([expect.objectContaining({ what: 'person', how: 'missing', count: 2, original: '["Tasks","Rooms"]' })]);
    for (const where of ['Default values', 'History']) expect(about(where), where).toEqual([expect.objectContaining({ how: 'missing' })]);
    expect(about('Comments')).toEqual([]);
  });
  it('and comments that somebody left out are counted, or it says that nobody knows how many there are', async () => {
    const without = await moved(inventedBase(3), { extra: { comments: false } });
    expect(without.about('Comments')).toEqual([expect.objectContaining({ what: 'value', how: 'missing', count: 2 })]);
    expect(without.counted('comments')).toEqual({ what: 'comments', there: 2, here: 0 });
    expect(without.o.airtable.asked.some(({ path }) => path.endsWith('/comments'))).toBe(false);
    const none = inventedBase(3);
    delete first(none, T.projects).comments;
    expect((await moved(none, { extra: { comments: false } })).about('Comments')).toEqual([]);
  });
});

it('a record that can’t be read is still counted as one of theirs', async () => {
  const base = inventedBase(3);
  base.records[T.rooms]!.push({ createdTime: 'never', fields: {} } as unknown as FakeRecord);
  const { counted } = await moved(base);
  expect(counted('records')).toEqual({ what: 'records', there: 37, here: 36 });
});

it('a key in a step that doesn’t exist here is nowhere on this computer afterwards', async () => {
  const base = inventedBase(3);
  const created = { type: 'recordCreated', inputs: { tableId: T.projects } };
  base.automations.push({ id: id('wfl', 'Hook'), name: 'Hook', trigger: created, nodes: [{ key: 'w1', type: 'sendToSlack', description: 'Tell them', inputs: { token: 'inventedSECRETinStep', headers: { 'X-One': 'inventedSECRETinHeader' }, message: 'A plain sentence' } }] });
  const { o, about } = await moved(base);
  expect(about('Hook / Tell them')[0]).toMatchObject({ what: 'step', how: 'missing', original: expect.stringMatching(/sendToSlack.*A plain sentence/) });
  const files = allFiles(o.folder).filter((path) => !path.endsWith('lock'));
  expect(files.some((path) => readFileSync(path).includes('A plain sentence'))).toBe(true);
  for (const path of files) for (const secret of ['inventedSECRETinStep', 'inventedSECRETinHeader']) expect(readFileSync(path).includes(secret), path).toBe(false);
});
