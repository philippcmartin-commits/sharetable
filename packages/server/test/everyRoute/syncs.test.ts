import { newId } from '@sharetable/shared';
import type { SyncRouteName } from '@sharetable/shared';
import { MARK } from './cast.ts';
import type { Send, Site, Things } from './cast.ts';
import { everyRoute, inBase, inTable } from './matrix.ts';
import type { Case } from './matrix.ts';

/** A table of another base, which only the first admin can open. */
const source = async (t: Things, send: Send): Promise<{ id: string; field: string }> => {
  const { id, fieldIds } = (await send('boss', 'POST', `/bases/${t.otherBase}/tables`, { name: `${MARK} Source ${newId('table')}`, fields: [{ name: `${MARK} Title`, type: 'text', options: {} }] })).body;
  return { id, field: fieldIds[0] };
};
/** One that rests, so that nothing goes on beside the test. The table of the base is its copy. */
const one = async ({ t, send, db }: Site): Promise<string> => {
  const known = db.prepare('SELECT id FROM syncs WHERE table_id = ?').get(t.table)?.['id'];
  if (known) return `/bases/${t.base}/syncs/${String(known)}`;
  const [id, { id: from, field }] = [newId('sync'), await source(t, send)];
  db.prepare(`INSERT INTO syncs (id, source_base_id, source_table_id, base_id, table_id, keeper_id, may_create, may_delete, may_add_options, state, reason, seen_seq, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, 'paused', 'byPerson', 0, 't')`).run(id, t.otherBase, from, t.base, t.table, t.people.boss);
  db.prepare("INSERT INTO sync_fields (sync_id, slot, source_field_id, field_id, how, goes_back) VALUES (?, 1, ?, ?, 'same', 0)").run(id, field, t.nameField);
  return `/bases/${t.base}/syncs/${id}`;
};
const at = (what: string, ...body: unknown[]): Case['request'] => async (_t, _actor, _send, site) => [`${await one(site)}${what}`, ...body];
/** Managing access is for Owners. */
const managers = (reads = false) => inBase('owner', { reads });
/** And whoever changes what goes along needs the rights on both sides. The Owner of the one base has none in the other. */
const both = inBase('owner', { but: { owner: 'notAllowed' } });
const cases: Record<SyncRouteName, Case> = {
  listSyncs: { expected: managers(true), request: async (t, _actor, _send, site) => { await one(site); return [`/bases/${t.base}/syncs`]; } },
  readSyncOffer: { expected: inTable('viewer', { reads: true }), request: (t) => [`${t.inTable}/syncOffer?into=${t.otherBase}`] },
  // The table of the other base is unknown to the Owner of this one.
  createSync: { expected: inBase('owner', { but: { owner: 'notFound' } }), request: async (t, _actor, send) => { const { id, field } = await source(t, send); return [`/bases/${t.base}/syncs`, { sourceTableId: id, fields: [{ fieldId: field }] }]; } },
  changeSync: { expected: both, request: at('', { mayDelete: true }) },
  pauseSync: { expected: managers(), request: at('/pause') },
  resumeSync: { expected: both, request: at('/resume') },
  takeOverSync: { expected: both, request: at('/takeOver') },
  // It rests.
  compareSync: { through: 'conflict', expected: managers(), request: at('/compare') },
  linkSyncNames: { expected: both, request: async (t, _actor, _send, site) => {
    const path = await one(site);
    site.db.exec("UPDATE sync_fields SET how = 'names'");
    return [`${path}/names`, { namesFieldId: t.nameField, table: { name: `${MARK} Names ${newId('table')}` }, makes: true, name: `${MARK} Link ${newId('field')}` }];
  } },
  unlinkSyncNames: { expected: managers(), request: async (t, _actor, _send, site) => {
    const path = await one(site);
    site.db.prepare('INSERT OR IGNORE INTO sync_names (field_id, sync_id, names_field_id, table_id, makes) VALUES (?1, ?2, ?1, ?3, 0)').run(t.nameField, path.split('/').at(-1)!, t.table);
    return [`${path}/names/${t.nameField}`];
  } },
  endSync: { expected: managers(), request: at('') },
  readSyncLog: { expected: managers(true), request: at('/log') },
};
everyRoute(cases);
