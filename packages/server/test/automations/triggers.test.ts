import { newId } from '@sharetable/shared';
import type { Id, Trigger } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { createComment, editComment, setReaction } from '../../src/data/comments/write.ts';
import { recalculateByClock } from '../../src/data/calculation/clock.ts';
import { createRecords, deleteRecords } from '../../src/data/records/write.ts';
import { baseId, lastSeq, options, p, t, tables, users, where } from '../records/fixture.ts';
import { all, matchingWorld, more } from './matching.ts';
import type { MatchingWorld } from './matching.ts';
import { MINUTE } from './world.ts';

const { projects, tasks } = tables;
const isDone = where(p.status, 'is', options.done);
const isOpen = where(p.status, 'is', options.open);
/** What each trigger started, by the place of the record in `ids`. */
async function result(w: MatchingWorld, on: Id<'automation'>, ids: readonly string[]): Promise<number[]> {
  await w.matcher.round();
  return w.started(on).map(({ record }) => ids.indexOf(record ?? ''));
}
/** An event of a kind that another part writes. */
function happen(w: MatchingWorld, kind: string, id: string, subject: unknown): void {
  w.db.prepare("INSERT INTO events (at, kind, base_id, table_id, record_id, revision, changes, after, link_names, subject, cause) VALUES (?, ?, ?, ?, ?, 1, '{}', '{}', '{}', ?, ?)")
    .run(new Date(w.now).toISOString(), kind, baseId, projects, id, JSON.stringify(subject), JSON.stringify({ userId: users.ben, via: 'app' }));
}

describe('what starts an automation', () => {
  it('record created: only new records of this table', async () => {
    const w = matchingWorld();
    const on = w.on({ type: 'recordCreated', tableId: projects });
    const a = w.project({ [p.name]: 'A' });
    w.change(a, { [p.name]: 'B' });
    w.create(tasks, { [t.title]: 'T' });
    const b = w.project({});
    expect(await result(w, on, [a, b])).toEqual([0, 1]);
    // The first run has the record as it was when it was made.
    expect(w.started(on)[0]).toMatchObject({ key: `event:${lastSeq(w.db) - 3}`, data: { id: a, url: `http://here/${baseId}/${projects}/${a}`, cells: { [p.name]: 'A', [p.status]: null, [p.count]: 0 }, actingUser: { id: users.ada, name: 'Ada', email: 'ada@example.com' } } });
  });
  it('record updated: watched fields, also calculated ones, never a new record', async () => {
    const w = matchingWorld();
    const watches = (fieldIds: Extract<Trigger, { type: 'recordUpdated' }>['fieldIds'], viewId: Id<'view'> | null = null) => w.on({ type: 'recordUpdated', tableId: projects, fieldIds, viewId });
    const [any, budget, count, done] = [watches('all'), watches([p.budget, p.tags]), watches([p.count]), watches('all', w.view(isDone))];
    const [a, b] = [w.project({ [p.name]: 'A' }), w.project({ [p.name]: 'B' })];
    await w.matcher.round();
    expect(w.runs()).toHaveLength(0);
    w.change(a, { [p.budget]: 5 });
    w.change(a, { [p.budget]: 5 });
    w.change(b, { [p.status]: options.done });
    w.create(tasks, { [t.title]: 'T', [t.project]: [b] });
    expect(await result(w, any, [a, b])).toEqual([0, 1, 1]);
    expect([await result(w, budget, [a, b]), await result(w, count, [a, b]), await result(w, done, [a, b])]).toEqual([[0], [1], [1, 1]]);
    // In the view before the change is not enough.
    w.change(b, { [p.status]: options.open });
    expect(await result(w, done, [a, b])).toEqual([1, 1]);
  });
  it('record updated: also when only the time changed the result', async () => {
    const w = matchingWorld();
    const on = w.on({ type: 'recordUpdated', tableId: projects, fieldIds: [more.clock], viewId: null });
    const other = w.on({ type: 'recordUpdated', tableId: projects, fieldIds: [p.name], viewId: null });
    const a = w.project({});
    w.clock.ms += 7 * MINUTE;
    await recalculateByClock(w.store, baseId, w.now - 7 * MINUTE, w.now);
    expect([await result(w, on, [a]), await result(w, other, [a])]).toEqual([[0], []]);
    expect(w.started(on)[0]).toMatchObject({ cause: { via: 'clock' }, data: { cells: { [more.clock]: 7 }, actingUser: null } });
    expect(w.db.prepare("SELECT count(*) AS n FROM events WHERE json_extract(cause, '$.via') = 'clock'").get()).toEqual({ n: 0 });
  });
  it('record matches and record enters view: when it begins, also for a new record', async () => {
    const w = matchingWorld();
    const ons = [w.on({ type: 'recordMatches', tableId: projects, filter: isDone }), w.on({ type: 'recordEntersView', tableId: projects, viewId: w.view(isDone) })];
    const all = w.on({ type: 'recordEntersView', tableId: projects, viewId: w.view(null) });
    const [a, b] = [w.project({ [p.status]: options.done }), w.project({ [p.status]: options.open })];
    w.change(a, { [p.name]: 'still done' });
    w.change(b, { [p.status]: options.done });
    for (const on of ons) expect(await result(w, on, [a, b])).toEqual([0, 1]);
    expect(await result(w, all, [a, b])).toEqual([0, 1]);
  });
  it('cell value changed: from and to', async () => {
    const w = matchingWorld();
    const changes = (from: boolean, to: boolean) => w.on({ type: 'cellChanged', tableId: projects, fieldId: p.status, from: from ? isOpen : null, to: to ? isDone : null });
    const [both, from, to, any] = [changes(true, true), changes(true, false), changes(false, true), changes(false, false)];
    const a = w.project({ [p.status]: options.done });
    const b = w.project({ [p.status]: options.open });
    w.change(a, { [p.name]: 'A' });
    w.change(b, { [p.status]: options.done, [p.name]: 'B' });
    w.change(b, { [p.status]: null });
    w.change(b, { [p.status]: options.done });
    w.change(b, { [p.status]: options.open });
    w.change(b, { [p.status]: null });
    expect([await result(w, both, [a, b]), await result(w, from, [a, b]), await result(w, to, [a, b]), await result(w, any, [a, b])]).toEqual([[1], [1, 1], [1, 1], [1, 1, 1, 1, 1]]);
  });
  it('cell value changed: the name of a link that was taken away, also because its record was deleted', async () => {
    const w = matchingWorld();
    const [acme, other] = [w.project({ [p.name]: 'Acme' }), w.project({ [p.name]: 'Other' })];
    const [one, two, three] = w.create(tasks, { [t.project]: [acme] }, { [t.project]: [acme] }, { [t.project]: [other] });
    const on = w.on({ type: 'cellChanged', tableId: tasks, fieldId: t.project, from: where(t.project, 'contains', 'acme'), to: null });
    w.update(tasks, one!, { [t.project]: [other] });
    w.update(tasks, three!, { [t.project]: [] });
    deleteRecords(w.store, w.full, { tableId: projects, ids: [acme] });
    expect(await result(w, on, [one!, two!, three!])).toEqual([0, 1]);
  });
  it('form submitted: this form only', async () => {
    const w = matchingWorld();
    const [form, otherForm] = [w.view(null, { form: true }), w.view(null, { form: true })];
    const on = w.on({ type: 'formSubmitted', tableId: projects, formId: form });
    const created = w.on({ type: 'recordCreated', tableId: projects });
    const send = (formId?: string) => createRecords(w.store, w.full, { tableId: projects, records: [{ fields: {} }], ...(formId ? { formId } : {}) }).records[0]!.id;
    const ids = [send(form), send(otherForm), send()];
    expect([await result(w, on, ids), await result(w, created, ids)]).toEqual([[0], [0, 1, 2]]);
  });
  it('button clicked: the automation of the button only', async () => {
    const w = matchingWorld();
    const [on, other] = [w.on({ type: 'buttonClicked', tableId: projects }), w.on({ type: 'buttonClicked', tableId: projects })];
    const a = w.project({});
    happen(w, 'buttonClicked', a, { automationId: on });
    expect([await result(w, on, [a]), await result(w, other, [a])]).toEqual([[0], []]);
    expect(w.started(on)[0]?.data.actingUser).toMatchObject({ name: 'Ben' });
  });
  it('comment created and reaction added: level and emoji, with the text of that time', async () => {
    const w = matchingWorld();
    const scopes = ['topLevel', 'replies', 'all'] as const;
    const comments = scopes.map((scope) => w.on({ type: 'commentCreated', tableId: projects, scope }));
    const reactions = [w.on({ type: 'reactionAdded', tableId: projects, scope: 'replies', emoji: null }), w.on({ type: 'reactionAdded', tableId: projects, scope: 'all', emoji: '👍' })];
    const matches = w.on({ type: 'recordMatches', tableId: projects, filter: isDone });
    const recordId = w.project({ [p.status]: options.done });
    const place = { tableId: projects, recordId };
    const first = createComment(w.store, w.full, { ...place, text: 'First', replyTo: null });
    const reply = createComment(w.store, w.full, { ...place, text: 'Reply', replyTo: first.id });
    w.clock.ms += 1000;
    setReaction(w.store, w.full, { ...place, commentId: first.id, emoji: '👍', on: true });
    setReaction(w.store, w.full, { ...place, commentId: reply.id, emoji: '🎉', on: true });
    w.clock.ms += 1000;
    editComment(w.store, w.full, { ...place, commentId: first.id, text: 'Later' });
    await w.matcher.round();
    const texts = (on: Id<'automation'>) => w.started(on).map(({ data }) => [data.comment?.text, data.reaction?.emoji].join(''));
    expect(comments.map(texts)).toEqual([['First'], ['Reply'], ['First', 'Reply']]);
    expect(reactions.map(texts)).toEqual([['Reply🎉'], ['First👍']]);
    expect(w.started(comments[1]!)[0]?.data.comment).toEqual({ id: reply.id, text: 'Reply', authorId: users.ada, isReply: true });
    expect(w.started(matches)).toHaveLength(1);
  });
  it('nothing starts with a view that is personal, a form, gone, or asks for the current user', async () => {
    const w = matchingWorld();
    const mine = { match: 'any' as const, items: [{ fieldId: p.owner, operator: 'isNot' as const, value: { actor: 'currentUser' as const } }, { fieldId: p.name, operator: 'isEmpty' as const }] };
    const views = [w.view(null, { personal: true }), w.view(mine), w.view(null, { form: true }), newId('view')];
    const ons = views.flatMap((viewId) => [w.on({ type: 'recordEntersView', tableId: projects, viewId }), w.on({ type: 'recordUpdated', tableId: projects, viewId, fieldIds: 'all' })]);
    const a = w.project({});
    w.change(a, { [p.budget]: 1 });
    for (const on of ons) expect(await result(w, on, [a])).toEqual([]);
    expect(w.waiting()).toBe(0);
  });
  it('a condition on a linked name reads the name of that time', async () => {
    const w = matchingWorld();
    const acme = w.project({ [p.name]: 'Acme' });
    const on = w.on({ type: 'recordMatches', tableId: tasks, filter: all({ fieldId: t.project, operator: 'contains', value: 'acme' }) });
    const [task] = w.create(tasks, { [t.project]: [acme] });
    w.change(acme, { [p.name]: 'Other' });
    expect(await result(w, on, [task!])).toEqual([0]);
    expect(w.started(on)[0]?.data.cells?.[t.project]).toEqual([{ id: acme, name: 'Acme' }]);
    expect(w.members(on)).toEqual([]);
  });
});
