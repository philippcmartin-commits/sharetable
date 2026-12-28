import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FieldDescription, FieldUpdate, Id, TableDescription, ViewDescription } from '@sharetable/shared';
import { ApiError } from '../../src/api/ApiError.ts';
import { changeView } from '../../src/structure/actions.ts';
import { draftOf, withLines, withType } from '../../src/structure/field/fieldDraft.ts';
import type { Around, FieldDraft } from '../../src/structure/field/fieldDraft.ts';
import { changesOf, onNewer, saveField } from '../../src/structure/field/saveField.ts';

const { sent, answers } = vi.hoisted((): { sent: { name: string; body: unknown }[]; answers: (() => unknown)[] } => ({ sent: [], answers: [] }));
vi.mock('../../src/api/call.ts', () => ({
  setAround: () => undefined,
  call: (name: string, { body }: { body?: unknown } = {}) => { if (name !== 'describeBase') sent.push({ name, body }); return Promise.resolve().then(() => answers.shift()?.()); },
}));
vi.mock('../../src/state/live.ts', () => ({ live: { listen: () => undefined, open: () => undefined, close: () => undefined } }));
afterEach(() => { sent.length = 0; answers.length = 0; });

const place = { baseId: 'appA' as Id<'base'>, tableId: 'tblA' as Id<'table'> };
const opened = { id: 'fldState', tableId: 'tblA', name: 'State', description: 'Where it is', type: 'singleSelect', options: { options: [{ id: 'selA', name: 'New', color: 'blue' }] }, access: 'editable', revision: 'r1' } as unknown as FieldDescription;
const own = draftOf(opened);
const toText = { ...own, type: 'text', options: {} } as FieldDraft;
const answer = (more: Partial<FieldUpdate>): (() => FieldUpdate) => () => ({ loses: false, warnings: [], ...more }) as FieldUpdate;
const conflict = (what: string) => (): never => { throw new ApiError('conflict', 'No', [what]); };

describe('saving a field', () => {
  it('sends only what this person changed', async () => {
    expect(await saveField(place, own, opened, null)).toEqual({ at: 'done', warnings: [] });
    expect(sent).toEqual([]);
    answers.push(answer({}));
    await saveField(place, { ...own, name: 'Stage' }, opened, null);
    expect(sent.map(({ body }) => body)).toEqual([{ field: { name: 'Stage' }, acceptLoss: false }]);
  });
  it('asks before it changes the type, and only takes something away after the review', async () => {
    answers.push(answer({ loses: true }));
    const review = await saveField(place, toText, opened, null);
    expect(review).toEqual({ at: 'review', answer: { loses: true, warnings: [] } });
    expect(sent).toEqual([{ name: 'updateField', body: { field: { type: 'text', options: {} }, ifRevision: 'r1', dryRun: true } }]);
    answers.push(answer({ warnings: ['Known already'] }));
    expect(await saveField(place, toText, opened, answer({ loses: true })())).toEqual({ at: 'done', warnings: [] });
    expect(sent[1]?.body).toEqual({ field: { type: 'text', options: {} }, ifRevision: 'r1', acceptLoss: true });
  });
  it('shows the review again when there is something to lose that it did not have', async () => {
    answers.push(answer({}), conflict('acceptLoss'), answer({ loses: true }));
    expect(await saveField(place, toText, opened, null)).toEqual({ at: 'review', answer: { loses: true, warnings: [] } });
    expect((sent[1]?.body as { acceptLoss: boolean }).acceptLoss).toBe(false);
  });
  it('passes on what the server says about a new name, which had no review', async () => {
    answers.push(answer({ warnings: ['A script has the old name'] }));
    expect(await saveField(place, { ...own, name: 'Stage' }, opened, null)).toEqual({ at: 'done', warnings: ['A script has the old name'] });
  });
  it('says that somebody else was faster, and lets other mistakes through', async () => {
    answers.push(conflict('ifRevision'));
    expect(await saveField(place, toText, opened, null)).toEqual({ at: 'newer' });
    answers.push(conflict('name'));
    await expect(saveField(place, { ...own, name: 'Budget' }, opened, null)).rejects.toThrow('No');
  });
});
describe('the default value of a field', () => {
  const begun = { ...opened, default: { is: 'value', value: 'selA' } } as unknown as FieldDescription;
  it('is sent only if this person changed it, and then with the state they saw', async () => {
    expect(changesOf(draftOf(begun), begun)).toEqual({});
    expect(changesOf({ ...draftOf(begun), default: null }, begun)).toEqual({ default: null });
    answers.push(answer({}));
    await saveField(place, { ...own, default: { is: 'value', value: 'selA' } }, opened, null);
    expect(sent[0]?.body).toEqual({ field: { default: { is: 'value', value: 'selA' } }, ifRevision: 'r1', acceptLoss: false });
  });
  it('is left to the server when the type changes', () => {
    const other = withType(draftOf(begun), 'multiSelect', begun, { base: { timeZone: 'UTC', tables: [] }, table: { fields: [] } } as unknown as Around);
    expect(other.default).toBeUndefined();
    expect(changesOf(other, begun)).not.toHaveProperty('default');
  });
  it('that was chosen here goes without an option that went away after it', () => {
    const chosen = { ...own, default: { is: 'value', value: 'selA' }, options: { options: [] } } as FieldDraft;
    expect(changesOf(chosen, opened)).toMatchObject({ default: null });
    expect(changesOf({ ...own, type: 'multiSelect', default: { is: 'value', value: ['selA', 'selGone'] } } as FieldDraft, opened)).toMatchObject({ default: { is: 'value', value: ['selA'] } });
  });
});
describe('a field that somebody else changed meanwhile', () => {
  const newest = { ...opened, name: 'Status', description: 'New text', options: { options: [{ id: 'selB', name: 'Old', color: 'red' }] } } as unknown as FieldDescription;
  it('gives what this person left alone', () => {
    expect(onNewer({ ...own, description: 'Mine' }, opened, newest)).toEqual({ ...draftOf(newest), description: 'Mine' });
    expect(onNewer(toText, opened, newest)).toEqual({ name: 'Status', description: 'New text', default: null, type: 'text', options: {} });
  });
  it('gives its default value, unless this person chose another or another type', () => {
    const theirs = { ...newest, default: { is: 'value', value: 'selB' } } as unknown as FieldDescription;
    expect(onNewer({ ...own, description: 'Mine' }, opened, theirs).default).toEqual({ is: 'value', value: 'selB' });
    expect(onNewer(toText, opened, theirs)).toHaveProperty('default', undefined);
    expect(onNewer({ ...own, default: { is: 'value', value: 'selA' } }, opened, theirs).default).toEqual({ is: 'value', value: 'selA' });
  });
  it('is only changed where the two differ', () => { expect(changesOf(onNewer({ ...own, name: 'Mine' }, opened, newest), newest)).toEqual({ name: 'Mine' }); });
});
describe('options that stand in "several at once"', () => {
  it('belong to the field, also without a click on "Add"', () => {
    const whole = withLines(own, 'New\nWaiting\n\nDone');
    expect(whole.type === 'singleSelect' && whole.options.options.map(({ name }) => name)).toEqual(['New', 'Waiting', 'Done']);
    expect([withLines(own, null), withLines(own, ' \n'), withLines(toText, 'Waiting')]).toEqual([own, own, toText]);
  });
});
it('renaming a view sends the name and nothing else', async () => {
  const view = { id: 'viwA', name: 'All', personal: false, locked: true, config: { kind: 'grid' }, revision: 'r1' } as unknown as ViewDescription;
  await changeView(place.baseId, { id: 'tblA' } as unknown as TableDescription, view, { name: 'Mine' });
  expect(sent).toEqual([{ name: 'updateView', body: { name: 'Mine' } }]);
});
