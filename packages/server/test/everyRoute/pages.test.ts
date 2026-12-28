import { newId } from '@sharetable/shared';
import type { PageRouteName } from '@sharetable/shared';
import { meant } from '../pages/meant.ts';
import { MARK } from './cast.ts';
import type { Things } from './cast.ts';
import { everyRoute, inBase } from './matrix.ts';
import type { Case, Expected } from './matrix.ts';

const all = (t: Things) => `/bases/${t.base}/interfaces`;
const one = (t: Things) => `${all(t)}/${t.portal}`;
const page = (t: Things, which: keyof Things['pages'] = 'start') => `${one(t)}/pages/${t.pages[which]}`;
const EMPTY = { type: 'overview', text: '', pageIds: [] };

/** A role on the interface is enough. Roles on the base count on its interfaces too, a role on one table doesn't. Tokens can build pages, but not look through them. */
const readers = (reads: boolean, tokens?: 'read'): Expected => inBase('viewer', { reads, ...(tokens ? { tokens } : {}), but: { pageOnly: 'yes' } });
/** Building needs `interface.edit`, which the one with the interface hasn't. They know that it is there. */
const builders = (but: Partial<Expected> = {}, tokens?: 'read' | 'write'): Expected => inBase('creator', { ...(tokens ? { tokens } : {}), but: { pageOnly: 'notAllowed', ...but } });

const clickOfMyOwn: Case['request'] = async (t, actor, send) => {
  const made = await send('boss', 'POST', `${t.inTable}/records`, { records: [{ fields: { [t.nameField]: `${MARK} Clicked` } }] });
  const click = `${page(t, 'actions')}/buttons/go/${made.body.records[0].id}`;
  const own = await send(actor, 'POST', click);
  const who = own.status === 200 ? actor : 'boss';
  const { runId } = own.status === 200 ? own.body : (await send(who, 'POST', click)).body;
  // What the run changes must not look like a change by the request.
  while (['waiting', 'running'].includes((await send(who, 'GET', `${page(t, 'actions')}/clicks/${runId}`)).body.status));
  return [`${page(t, 'actions')}/clicks/${runId}`];
};

const choicesOfALink: Case['request'] = async (t, actor, send) => {
  const { id: fieldId } = (await send('boss', 'POST', `${t.inTable}/fields`, { name: `${MARK} Next for ${actor} ${newId('field')}`, type: 'link', options: { tableId: t.table } })).body;
  const source = { tableId: t.table, filter: null, sort: [], fields: [{ fieldId, editable: true, linkChoices: { match: 'all', items: [{ fieldId: t.nameField, operator: 'isNotEmpty' }] } }], allowCreate: false, allowDelete: false, allowComments: false, detailPageId: null };
  const { id, revision } = (await send('boss', 'POST', `${one(t)}/pages`, { name: 'Links', draft: { type: 'record', source, buttons: [] } })).body;
  await meant((more) => send('boss', 'POST', `${one(t)}/pages/${id}/publish`, { ifRevision: revision, ...more }));
  return [`${one(t)}/pages/${id}/choices`, { fieldId }];
};

const cases: Record<PageRouteName, Case> = {
  // Whoever has one table can open the base, and gets an empty list.
  listInterfaces: { expected: { ...readers(true, 'read'), tableOnly: 'yes', tableToken: 'yes', besideToken: 'yes' }, request: (t) => [all(t)] },
  // On the base, so the one who only has the interface doesn't learn that it exists.
  createInterface: { expected: builders({ pageOnly: 'notFound' }, 'write'), request: (t) => [all(t), { name: 'New' }] },
  updateInterface: { expected: builders(), request: (t) => [one(t), { name: 'Renamed', before: null }] },
  removeInterface: { expected: builders(), request: (t) => [one(t)] },
  readPage: { expected: readers(true), request: (t) => [page(t)] },
  // A token that only reads never has the right to build.
  readPageDraft: { expected: builders({ viewingAs: 'notAllowed', readToken: 'notAllowed' }, 'read'), request: (t) => [`${page(t)}/draft`] },
  readPageCode: { expected: readers(true), request: (t) => [`${page(t, 'board')}/code`] },
  createPage: { expected: builders({}, 'write'), request: (t) => [`${one(t)}/pages`, { name: 'Another', draft: EMPTY }] },
  updatePage: { expected: builders({}, 'write'), request: (t) => [page(t), { name: 'Changed', draft: EMPTY, before: t.pages.numbers, ifRevision: '1' }] },
  duplicatePage: { expected: builders(), request: (t) => [`${page(t)}/copy`] },
  removePage: { expected: builders(), request: (t) => [page(t)] },
  // Not for a token: the refusal of the route itself tells it which tables have to be named.
  planPublishing: { expected: builders(), request: (t) => [`${page(t)}/publish/plan`, { ifRevision: '1' }] },
  publishPage: { expected: builders({}, 'write'), request: (t) => [`${page(t)}/publish`, { ifRevision: '1' }] },
  unpublishPage: { expected: builders(), request: (t) => [`${page(t)}/publish`] },
  readItem: { alone: true, expected: readers(true), request: (t) => [`${page(t, 'numbers')}/items/0`, {}] },
  // Reading isn't enough, because it is a question of whoever changes the link.
  searchPageChoices: { expected: inBase('editor', { reads: true, but: { pageOnly: 'notAllowed' } }), request: choicesOfALink },
  clickPageButton: { expected: readers(false), request: (t) => [`${page(t, 'actions')}/buttons/go/${t.record}`] },
  // Whoever looks through the eyes of somebody else can't click, so there is no click of their own.
  readPageClick: { expected: { ...readers(true), viewingAs: 'notFound' }, request: clickOfMyOwn },
};
everyRoute(cases);
