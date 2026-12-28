import { describe, expect, it } from 'vitest';
import { ROUTES } from '@sharetable/shared';
import type { BodyInput, Id } from '@sharetable/shared';
import * as structure from '../../src/data/structure/index.ts';
import { code, office } from './office.ts';
import { input, view } from './workshop.ts';

const red = { id: 'selAAAAAAAAAAAAAA', name: 'Red', color: 'red' };
const blue = { id: 'selBBBBBBBBBBBBBB', name: 'Blue', color: 'blue' };
type Request = BodyInput<'updateField'>;

/** The office with a choice that a record uses, and a colleague who builds at the same time. */
function together() {
  const o = office();
  const color = o.field(o.clients, input('Color', 'singleSelect', { options: [red] }, 'Paint')).id;
  const client = o.add(o.clients, { [o.name]: 'Roofs', [color]: red.id });
  const now = (who = o.owner) => o.fieldFor(who, o.clients, color)!;
  const send = (request: Request, who = o.owner) => o.update(o.clients, color, request, o.as(who));
  return { ...o, color, client, now, send, value: () => o.cell(o.clients, client, color) };
}

describe('a change of a field', () => {
  it('with the name or the description alone leaves everything else to the others', () => {
    const t = together();
    t.send({ field: { name: 'State', type: 'singleSelect', options: { options: [red, blue] } } }, t.creator);
    t.set(t.clients, t.client, { [t.color]: blue.id });
    t.send({ field: { description: 'The colour of the roof' } });
    expect([t.now(), t.value()]).toMatchObject([{ name: 'State', description: 'The colour of the roof', options: { options: [red, blue] } }, blue.id]);
    t.send({ field: { name: 'Colour' } });
    expect([t.now(), t.value()]).toMatchObject([{ name: 'Colour', description: 'The colour of the roof', options: { options: [red, blue] } }, blue.id]);
  });
  it('keeps the formula, the filter and the other side when only the name is sent', () => {
    const o = office();
    const double = o.field(o.clients, input('Double', 'formula', { formula: '{Rate} * 2' }));
    const count = o.field(o.clients, input('Count', 'count', { linkFieldId: o.back, filter: { match: 'all', items: [{ fieldId: o.title, operator: 'contains', value: 'a' }] } }));
    const stored = () => [double.id, count.id, o.client].map((id) => o.schema().fields.get(id)!.options);
    const before = stored();
    o.update(o.clients, double.id, { field: { name: 'Twice' } });
    o.update(o.clients, count.id, { field: { name: 'Projects with a' } });
    o.update(o.projects, o.client, { field: { name: 'Customer' } });
    expect(stored()).toEqual(before);
    expect(o.wrong()).toEqual([]);
  });
  it('needs type and options together', () => {
    const read = (field: object) => ROUTES.updateField.body.safeParse({ field }).success;
    expect([{}, { name: 'A' }, { type: 'text' }, { type: 'number', options: { precision: 0 } }, { options: {} }, { type: 'number' }, { type: 'number', options: { precision: 99 } }].map(read))
      .toEqual([true, true, true, true, false, false, false]);
  });
  it('is refused when somebody else was faster, and then nothing changes', () => {
    const t = together();
    const { revision } = t.now();
    t.send({ field: { type: 'singleSelect', options: { options: [red, blue] } } }, t.creator);
    const late = (dryRun: boolean) => code(() => t.send({ field: { type: 'singleSelect', options: { options: [{ ...red, name: 'Dark red' }] } }, dryRun, ifRevision: revision, acceptLoss: true }));
    expect([late(true), late(false)]).toEqual(['conflict', 'conflict']);
    expect(t.now().options).toEqual({ options: [red, blue] });
    t.send({ field: { type: 'singleSelect', options: { options: [{ ...red, name: 'Dark red' }, blue] } }, ifRevision: t.now().revision });
    expect(t.now().options).toMatchObject({ options: [{ name: 'Dark red' }, blue] });
  });
  it('has the same revision until the content changes, for everyone who sees the same', () => {
    const t = together();
    const first = t.now().revision;
    t.set(t.clients, t.client, { [t.color]: null });
    expect([t.now().revision, t.now(t.creator).revision, t.now(t.viewer).revision]).toEqual([first, first, first]);
    t.send({ field: { description: 'Other' } });
    expect(t.now().revision).not.toBe(first);
    t.send({ field: { description: 'Paint' } });
    expect(t.now().revision).toBe(first);
  });
  it('tells nothing about a hidden condition by its revision', () => {
    const o = office();
    o.fieldRule(o.viewer, o.rate, 'hidden');
    const of = (value: number) => ({ linkFieldId: o.client, filter: { match: 'all', items: [{ fieldId: o.rate, operator: 'gt', value }] } });
    const { id } = o.field(o.projects, input('Good', 'count', of(5)));
    const seen = (who: Id<'user'>) => o.fieldFor(who, o.projects, id)!.revision;
    const before = [seen(o.viewer), seen(o.owner)];
    o.update(o.projects, id, { field: { type: 'count', options: of(6) } });
    expect([seen(o.viewer) === before[0], seen(o.owner) === before[1]]).toEqual([true, false]);
  });
});

describe('a change that loses something', () => {
  const without = { type: 'singleSelect', options: { options: [blue] } } as const;
  it('is refused until it is accepted, and the dry run says so first', () => {
    const t = together();
    expect(code(() => t.send({ field: without }))).toBe('conflict');
    expect([t.now().options, t.value()]).toEqual([{ options: [red] }, red.id]);
    expect(t.send({ field: without, dryRun: true })).toMatchObject({ problemCount: 1, loses: true, problems: [{ recordId: t.client, message: 'This option was removed' }] });
    expect(t.value()).toBe(red.id);
    t.send({ field: without, acceptLoss: true });
    expect([t.now().options, t.value()]).toEqual([{ options: [blue] }, null]);
  });
  it('is only one that loses something: an option that nobody uses goes without a question', () => {
    const t = together();
    t.send({ field: { type: 'singleSelect', options: { options: [red, blue] } } });
    expect(t.send({ field: { type: 'singleSelect', options: { options: [red] } } })).toEqual({ warnings: [], problems: [], problemCount: 0, loses: false });
    expect(t.now().options).toEqual({ options: [red] });
  });
  it('counts records in the trash, because they can come back', () => {
    const t = together();
    t.remove(t.clients, t.client);
    expect(code(() => t.send({ field: without }))).toBe('conflict');
    expect(t.send({ field: without, dryRun: true })).toMatchObject({ problemCount: 0, loses: true, warnings: ['A record in the trash loses its value too.'] });
  });
  it('is one that ends a link on the other side as well', () => {
    const o = office();
    const toText: Request = { field: { type: 'text', options: {} } };
    expect(code(() => o.update(o.projects, o.client, toText))).toBe('conflict');
    expect(o.schema().fields.get(o.back)?.type).toBe('link');
    expect(o.update(o.projects, o.client, { ...toText, dryRun: true })).toMatchObject({ problemCount: 0, loses: true, warnings: [expect.stringMatching(/"Projects" in Clients will no longer be a link/)] });
    o.update(o.projects, o.client, { ...toText, acceptLoss: true });
    expect(o.schema().fields.get(o.back)?.type).toBe('longText');
  });
});

describe('a change of a view', () => {
  function shared(more = {}) {
    const o = office();
    const place = { baseId: o.base.id, tableId: o.clients };
    const { id } = structure.createView(o.context, o.as(), place, view({}, { name: 'Board', ...more }));
    const now = (who = o.owner) => o.tableFor(who, o.clients).views.find((one) => one.id === id)!;
    const send = (changes: BodyInput<'updateView'>, who = o.owner) => structure.updateView(o.context, o.as(who), place, id, ROUTES.updateView.body.parse(changes));
    const sorted = view({ sort: [{ fieldId: o.name, direction: 'asc' }] }).config;
    return { ...o, now, send, sorted };
  }
  it('with the name alone keeps the sort that somebody else just set', () => {
    const v = shared();
    v.send({ config: v.sorted }, v.creator);
    v.send({ name: 'Clients' });
    expect(v.now()).toMatchObject({ name: 'Clients', personal: false, locked: false, config: v.sorted });
    v.send({ locked: true });
    v.send({ name: 'Locked clients' });
    expect(v.now()).toMatchObject({ name: 'Locked clients', locked: true, config: v.sorted });
    expect(code(() => v.send({ config: view().config }))).toBe('conflict');
  });
  it('keeps a personal view personal', () => {
    const v = shared({ personal: true });
    v.send({ name: 'Mine' });
    expect([v.now().personal, v.tableFor(v.creator, v.clients).views.some(({ name }) => name === 'Mine')]).toEqual([true, false]);
  });
  it('is refused when somebody else was faster, and takes the whole view without a revision', () => {
    const v = shared();
    const { revision } = v.now();
    v.send({ name: 'Other' }, v.creator);
    expect(code(() => v.send({ config: v.sorted, ifRevision: revision }))).toBe('conflict');
    expect(v.now().config).toMatchObject({ sort: [] });
    v.send({ config: v.sorted, ifRevision: v.now().revision });
    v.send({ ...view(), name: 'Whole' });
    expect(v.now()).toMatchObject({ name: 'Whole', config: { sort: [] } });
  });
  it('counts for the revision only as far as the person sees it', () => {
    const v = shared();
    v.fieldRule(v.creator, v.rate, 'hidden');
    const before = v.now(v.creator).revision;
    v.send({ config: view({ fields: [{ fieldId: v.rate, hidden: true, width: 200 }] }).config });
    expect(v.now(v.creator).revision).toBe(before);
    v.send({ config: v.sorted, ifRevision: before }, v.creator);
    expect(v.now().config).toMatchObject({ sort: [{ fieldId: v.name }], fields: [{ fieldId: v.rate, width: 200 }] });
  });
});
