import { describe, expect, it } from 'vitest';
import { AppError } from '@sharetable/shared';
import type { Field, Id } from '@sharetable/shared';
import { input, workshop } from './workshop.ts';
import type { Workshop } from './workshop.ts';

const NUMBER = { precision: 0 };
/** Clients and projects with a link in both directions. */
function studio(w: Workshop) {
  const clients = w.table('Clients', input('Name', 'text'), input('Rate', 'number', NUMBER));
  const projects = w.table('Projects', input('Title', 'text'), input('Hours', 'number', NUMBER), input('Client', 'link', { tableId: clients.id, single: true }));
  const [name, rate] = clients.fieldIds as [Id<'field'>, Id<'field'>];
  const [title, hours, client] = projects.fieldIds as [Id<'field'>, Id<'field'>, Id<'field'>];
  const acme = w.add(clients.id, { [name]: 'Acme', [rate]: 5 });
  const bolt = w.add(clients.id, { [name]: 'Bolt', [rate]: 7 });
  const site = w.add(projects.id, { [title]: 'Site', [hours]: 10, [client]: [acme] });
  const app = w.add(projects.id, { [title]: 'App', [hours]: 3, [client]: [acme] });
  return { clients: clients.id, projects: projects.id, name, rate, title, hours, client, back: w.fieldNamed(clients.id, 'Projects').id, acme, bolt, site, app };
}
const options = (field: Field | undefined) => field?.options as Record<string, unknown>;

describe('creating fields', () => {
  it('says which character of a formula is wrong, as it was typed', () => {
    const w = workshop();
    const s = studio(w);
    const place = (formula: string, type = 'formula', more = {}): unknown => {
      try { w.field(s.projects, input('New', type, { formula, ...more })); } catch (error) { return error instanceof AppError && error.path; }
      return null;
    };
    const at = (formula: string, wrong: string) => { expect(place(formula), formula).toEqual(['options', 'formula', formula.indexOf(wrong)]); };
    at('{Hours} * ("a', '"a');
    at('{Hours} + {Nothing}', '{Nothing}');
    // Found only after the names became IDs, which are longer.
    at('{Hours} + Title & NOTHING({Hours})', 'NOTHING');
    at('IF({Hours} > 1, {Title}, )', ')');
    expect(place('{Hours} + {Hours} *')).toEqual(['options', 'formula', 19]);
    expect(place('SUM(values) + {Rate}', 'rollup', { linkFieldId: s.client, targetFieldId: s.rate, filter: null })).toEqual(['options', 'formula', 14]);
  });
  it('makes a table with its fields, a first view and a name for its records', () => {
    const w = workshop();
    const made = w.table('Things', input('Double', 'formula', { formula: '{amount} * 2' }), input('Amount', 'number', NUMBER));
    const table = w.schema().tables.get(made.id)!;
    expect([table.fields.map((field) => field.name), table.primaryFieldId]).toEqual([['Double', 'Amount'], made.fieldIds[0]]);
    expect(options(table.fields[0])).toMatchObject({ formula: `{${made.fieldIds[1]}} * 2`, result: 'number', timeZone: 'UTC' });
    const id = w.add(made.id, { [made.fieldIds[1]!]: 4 });
    expect(w.cell(made.id, id, made.fieldIds[0]!)).toBe(8);
    expect(w.count('SELECT count(*) AS n FROM views')).toBe(1);
  });
  it('gives a link its other side, with a free name', () => {
    const w = workshop();
    const s = studio(w);
    w.field(s.projects, input('Second', 'link', { tableId: s.clients }));
    const names = w.schema().tables.get(s.clients)!.fields.map((field) => field.name);
    expect(names).toEqual(['Name', 'Rate', 'Projects', 'Projects 2']);
    expect(w.cell(s.clients, s.acme, s.back)).toEqual([s.site, s.app]);
    const alone = w.field(s.projects, input('One way', 'link', { tableId: s.clients, withReverse: false }));
    expect(options(w.schema().fields.get(alone.id))).toMatchObject({ reverseFieldId: null, side: 'from' });
  });
  it('fills lookups, rollups, counts and formulas for records that exist', () => {
    const w = workshop();
    const s = studio(w);
    const sum = w.field(s.clients, input('Hours', 'rollup', { linkFieldId: s.back, targetFieldId: s.hours, filter: null, formula: 'SUM(values)' }));
    const count = w.field(s.clients, input('Long', 'count', { linkFieldId: s.back, filter: { match: 'all', items: [{ fieldId: s.hours, operator: 'gt', value: 5 }] } }));
    const rate = w.field(s.projects, input('Rate', 'lookup', { linkFieldId: s.client, targetFieldId: s.rate, filter: null }));
    const cost = w.field(s.projects, input('Cost', 'formula', { formula: '{Hours} * SUM({Rate})' }));
    expect([w.cell(s.clients, s.acme, sum.id), w.cell(s.clients, s.acme, count.id)]).toEqual([13, 1]);
    expect([w.cell(s.projects, s.site, rate.id), w.cell(s.projects, s.site, cost.id)]).toEqual([[{ recordId: s.acme, value: 5 }], 50]);
    expect(w.wrong()).toEqual([]);
  });
  it('keeps the format of a result until someone changes it or takes it away', () => {
    const w = workshop();
    const s = studio(w);
    const money = { type: 'currency', options: { precision: 2, symbol: '$' } };
    const cost = w.field(s.projects, input('Cost', 'formula', { formula: '{Hours} * 2', format: money })).id;
    const save = (more: object) => { w.change(s.projects, cost, input('Cost', 'formula', { formula: '{Hours} * 3', ...more })); return options(w.schema().fields.get(cost)); };
    expect(save({})).toMatchObject({ result: 'number', format: money });
    expect(save({ format: { type: 'percent', options: { precision: 0 } } })['format']).toMatchObject({ type: 'percent' });
    expect(save({ format: null })).not.toHaveProperty('format');
    expect(() => input('Cost', 'formula', { formula: '1', format: { type: 'rating', options: {} } })).toThrow();
  });
  it('keeps "last modified" of chosen fields when only its look changes, although the history is gone', () => {
    const w = workshop();
    const s = studio(w);
    const settings = (withTime: boolean, watchedFieldIds: string[]) => input('Changed', 'modifiedTime', { withTime, watchedFieldIds });
    const by = w.field(s.projects, input('By', 'modifiedBy', { watchedFieldIds: [s.hours] })).id;
    const at = w.field(s.projects, settings(true, [s.hours, s.title])).id;
    const shown = w.field(s.projects, input('Shown', 'formula', { formula: '{Changed} & ""' })).id;
    const known = [at, by, shown].map((id) => w.cell(s.projects, s.site, id));
    expect(known).not.toContain(null);
    w.run('DELETE FROM events');
    w.change(s.projects, at, settings(false, [s.title, s.hours]));
    w.change(s.projects, by, input('By', 'modifiedBy', { watchedFieldIds: [s.hours] }, 'Who did it'));
    expect([[at, by, shown].map((id) => w.cell(s.projects, s.site, id)), w.wrong()]).toEqual([known, []]);
    w.change(s.projects, at, settings(false, [s.title]));
    expect(w.cell(s.projects, s.site, at)).toBeNull();
  });
  it('fills "last modified" of chosen fields from the history', () => {
    const w = workshop();
    const s = studio(w);
    w.clock.ms += 60_000;
    w.set(s.projects, s.site, { [s.hours]: 11 });
    w.clock.ms += 60_000;
    w.set(s.projects, s.site, { [s.title]: 'Web site' });
    const at = w.field(s.projects, input('Hours changed', 'modifiedTime', { withTime: true, watchedFieldIds: [s.hours] }));
    const by = w.field(s.projects, input('Changed by', 'modifiedBy', { watchedFieldIds: [s.hours] }));
    expect([w.cell(s.projects, s.site, at.id), w.cell(s.projects, s.site, by.id)]).toEqual(['2026-12-25T12:01:00.000Z', w.owner]);
    w.change(s.projects, at.id, input('Title changed', 'modifiedTime', { withTime: true, watchedFieldIds: [s.title] }));
    expect(w.cell(s.projects, s.site, at.id)).toBe('2026-12-25T12:02:00.000Z');
  });
  const broken = (s: ReturnType<typeof studio>): [string, unknown, RegExp][] => [
    ['formula', { formula: '{Nothing} + 1' }, /no field with this name/], ['formula', { formula: '{Hours} +' }, /./], ['formula', { formula: 'DROP()' }, /no function/],
    ['formula', { formula: `{${s.rate}}` }, /no field with this name/],
    ['lookup', { linkFieldId: s.title, targetFieldId: s.name, filter: null }, /not a link/], ['lookup', { linkFieldId: s.client, targetFieldId: s.hours, filter: null }, /not in the linked table/],
    ['count', { linkFieldId: s.client, filter: { match: 'all', items: [{ fieldId: s.hours, operator: 'gt', value: 5 }] } }, /not in this table/],
    ['count', { linkFieldId: s.client, filter: { match: 'all', items: [{ fieldId: s.rate, operator: 'contains', value: 'x' }] } }, /no such condition/],
    ['link', { tableId: 'tblAAAAAAAAAAAAAA' }, /does not exist/], ['modifiedTime', { withTime: true, watchedFieldIds: [s.name] }, /not in the table/],
    ['button', { label: 'Go', color: 'blue', automationId: 'wflAAAAAAAAAAAAAA' }, /does not exist/],
    ['singleSelect', { options: [{ id: 'selAAAAAAAAAAAAAA', name: 'A', color: 'red' }, { id: 'selBBBBBBBBBBBBBB', name: 'a', color: 'red' }] }, /same name/],
  ];
  it('refuses what refers to nothing, and saves nothing', () => {
    const w = workshop();
    const s = studio(w);
    const before = w.count('SELECT count(*) AS n FROM fields');
    for (const [type, options, message] of broken(s)) expect(() => w.field(s.projects, input('New', type, options)), type).toThrow(message);
    expect(() => w.field(s.projects, input('HOURS', 'text'))).toThrow(/already a field/);
    expect(() => w.table('CLIENTS')).toThrow(/already a table/);
    expect(w.count('SELECT count(*) AS n FROM fields')).toBe(before);
  });
  it('refuses a circle, also through another table', () => {
    const w = workshop();
    const s = studio(w);
    const one = w.field(s.projects, input('One', 'formula', { formula: '{Hours}' }));
    w.field(s.projects, input('Two', 'formula', { formula: '{One}' }));
    expect(() => w.change(s.projects, one.id, input('One', 'formula', { formula: '{Two}' }))).toThrow(/own result/);
    expect(() => w.change(s.projects, one.id, input('One', 'formula', { formula: '{One}' }))).toThrow(/own result/);
    w.field(s.clients, input('Sum', 'rollup', { linkFieldId: s.back, targetFieldId: one.id, filter: null, formula: 'SUM(values)' }));
    const sum = w.field(s.projects, input('Of client', 'lookup', { linkFieldId: s.client, targetFieldId: w.fieldNamed(s.clients, 'Sum').id, filter: null }));
    expect(() => w.change(s.projects, one.id, input('One', 'formula', { formula: 'SUM({Of client})' }))).toThrow(/own result/);
    expect([options(w.schema().fields.get(one.id))['formula'], w.cell(s.projects, s.site, sum.id)]).toEqual([`{${s.hours}}`, [{ recordId: s.acme, value: 13 }]]);
  });
});

describe('renaming and removing', () => {
  it('keeps formulas working under a new name', () => {
    const w = workshop();
    const s = studio(w);
    const cost = w.field(s.projects, input('Cost', 'formula', { formula: '{Hours} * 2' }));
    w.change(s.projects, s.hours, input('Time', 'number', NUMBER));
    w.set(s.projects, s.site, { [s.hours]: 20 });
    expect(w.cell(s.projects, s.site, cost.id)).toBe(40);
  });
  it('keeps the field that names the records', () => {
    const w = workshop();
    const s = studio(w);
    expect(() => w.removeField(s.projects, s.title)).toThrow(/names the records/);
    expect(() => w.change(s.projects, s.title, input('Title', 'button', { label: 'x', color: 'red', automationId: null }))).toThrow(/names the records/);
  });
  it('takes both ends of a link away', () => {
    const w = workshop();
    const s = studio(w);
    w.removeField(s.clients, s.back);
    expect([w.schema().fields.has(s.client), w.schema().fields.has(s.back)]).toEqual([false, false]);
    expect(w.wrong()).toEqual([]);
    expect(w.count('SELECT count(*) AS n FROM links')).toBe(2);
    w.field(s.clients, input('Projects', 'text'));
  });
});
