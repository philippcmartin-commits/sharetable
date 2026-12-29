import type { RecordRouteName } from '@toastable/shared';
import { PASSWORD } from '../accounts/world.ts';
import { MARK, upload } from './cast.ts';
import type { ActorName, Send, Site, Things } from './cast.ts';
import { inBase, inTable, own } from './matrix.ts';
import type { Case } from './matrix.ts';

const cell = `${MARK} text`;
/** Something of the person's own, or null if they may not make it. */
const mine = async (send: Send, actor: ActorName, method: string, path: string, body: unknown): Promise<string | undefined> => (await send(actor, method, path, body)).body?.id;
const comment = (t: Things, actor: ActorName, send: Send) => mine(send, actor, 'POST', `${t.inTable}/records/${t.record}/comments`, { text: 'Own' });
async function ownExport(t: Things, actor: ActorName, send: Send): Promise<string> {
  const id = await mine(send, actor, 'POST', `${t.inTable}/exports`, { viewId: null });
  if (!id) return 'expAAAAAAAAAAAAAA';
  for (let tries = 0; tries < 200; tries += 1) {
    if ((await send(actor, 'GET', `${t.inTable}/exports/${id}/state`)).body.status !== 'running') break;
    await new Promise((done) => { setTimeout(done, 10); });
  }
  return id;
}

const read = { tokens: 'read', reads: true } as const;
const write = { tokens: 'write' } as const;
/** One example for each route, also for asking it through a page. */
export const recordCases: Record<RecordRouteName, Case> = {
  queryRecords: { alone: true, expected: inTable('viewer', read), request: (t) => [`${t.inTable}/records/query`, {}] },
  listRecords: { alone: true, expected: inTable('viewer', { reads: true }), request: (t) => [`${t.inTable}/records/list`, {}] },
  readRecord: { expected: inTable('viewer', read), request: (t) => [`${t.inTable}/records/${t.record}`] },
  createRecords: { alone: true, expected: inTable('editor', write), request: (t) => [`${t.inTable}/records`, { records: [{ fields: { [t.nameField]: cell } }] }] },
  updateRecords: { alone: true, expected: inTable('editor', write), request: (t) => [`${t.inTable}/records`, { records: [{ id: t.record, fields: { [t.nameField]: cell } }] }] },
  upsertRecords: { alone: true, expected: inTable('editor', write), request: (t) => [`${t.inTable}/records`, { matchBy: [t.nameField], records: [{ fields: { [t.nameField]: cell } }] }] },
  duplicateRecords: { alone: true, expected: inTable('editor'), request: (t) => [`${t.inTable}/records/duplicate`, { ids: [t.record] }] },
  linkNewRecords: { alone: true, expected: inTable('editor'), request: (t) => [`${t.inTable}/records/${t.record}/fields/${t.linkField}/new`, { links: [{ name: cell }] }] },
  deleteRecords: { expected: inTable('editor', { ...write, but: { archivist: 'yes' } }), request: (t) => [`${t.inTable}/records/delete`, { ids: [t.record] }] },
  readHiddenFields: { expected: inTable('viewer', { reads: true }), request: (t) => [`${t.inTable}/views/${t.view}/hidden/${t.record}`] },
  recordHistory: { expected: inTable('viewer', { tokens: 'read', reads: true }), request: (t) => [`${t.inTable}/records/${t.record}/history`] },
  restoreValue: { alone: true, expected: inTable('editor'), request: async (t, _actor, send) => [`${t.inTable}/records/${t.record}/history/restore`, { entry: (await send('boss', 'GET', `${t.inTable}/records/${t.record}/history`)).body.entries.at(-1).id, fieldId: t.nameField, side: 'after' }] },
  uploadAttachment: { alone: true, expected: inTable('editor', write), request: (t) => [`${t.inTable}/records/${t.record}/fields/${t.filesField}/attachments`, upload()] },
  readAttachment: { expected: inTable('viewer', read), request: (t) => [`${t.inTable}/records/${t.record}/fields/${t.filesField}/attachments/${t.attachment}`] },
  listComments: { expected: inTable('viewer', read), request: (t) => [`${t.inTable}/records/${t.record}/comments`] },
  createComment: { alone: true, expected: inTable('commenter', write), request: (t) => [`${t.inTable}/records/${t.record}/comments`, { text: 'Hello' }] },
  removeComment: { alone: true, expected: inTable('commenter'), request: async (t, actor, send) => [`${t.inTable}/records/${t.record}/comments/${await comment(t, actor, send) ?? t.comment}`] },
  removeCommentOfOther: { expected: inTable('owner'), request: (t) => [`${t.inTable}/records/${t.record}/comments/${t.comment}/any`] },
  editComment: { alone: true, expected: inTable('commenter'), request: async (t, actor, send) => [`${t.inTable}/records/${t.record}/comments/${await comment(t, actor, send) ?? t.comment}`, { text: 'Better' }] },
  commentVersions: { expected: inTable('viewer', read), request: (t) => [`${t.inTable}/records/${t.record}/comments/${t.comment}/versions`] },
  resolveComment: { alone: true, expected: inTable('commenter'), request: (t) => [`${t.inTable}/records/${t.record}/comments/${t.comment}/resolved`, { resolved: true }] },
  toggleReaction: { alone: true, expected: inTable('commenter'), request: (t) => [`${t.inTable}/records/${t.record}/comments/${t.comment}/reactions`, { emoji: '👍', on: true }] },
  createExport: { alone: true, expected: inTable('owner'), request: (t) => [`${t.inTable}/exports`, { viewId: null }] },
  readExportState: { expected: inTable('owner'), request: async (t, actor, send) => [`${t.inTable}/exports/${await ownExport(t, actor, send)}/state`] },
  readExport: { expected: inTable('owner'), request: async (t, actor, send) => [`${t.inTable}/exports/${await ownExport(t, actor, send)}`] },

  listTokens: { expected: own({ reads: true }), request: () => ['/me/tokens'] },
  createToken: { alone: true, expected: inBase('owner'), request: (t) => ['/me/tokens', { name: 'Script', baseIds: [t.base], canWrite: true }] },
  updateToken: { alone: true, expected: own(), request: (t, actor, _send, site) => [`/me/tokens/${tokenOf(site, t, actor)}`, { name: 'Renamed' }] },
  removeToken: { alone: true, expected: own(), request: (t, actor, _send, site) => [`/me/tokens/${tokenOf(site, t, actor)}`] },
};
/** Written directly, because most people here can't make one. */
function tokenOf({ db }: Site, t: Things, actor: ActorName): string {
  const id = `tok${actor.padEnd(14, 'A').slice(0, 14)}`;
  const userId = t.people[actor];
  if (userId) db.prepare("INSERT OR REPLACE INTO api_tokens (id, user_id, name, secret_hash, can_write, created_at) VALUES (?, ?, 'Own', ?, 0, 't')").run(id, userId, `${id}${PASSWORD}`);
  if (userId) db.prepare('INSERT OR REPLACE INTO api_token_bases (token_id, base_id) VALUES (?, ?)').run(id, t.base);
  return id;
}
