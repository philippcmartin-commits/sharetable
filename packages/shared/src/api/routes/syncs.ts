import { changeSyncSchema, createSyncSchema, linkSyncNamesSchema, syncLogSchema, syncOfferSchema } from '../syncs.ts';
import type { Route } from '../routeTypes.ts';

const SOURCE = 'on the source table: access.manage, export, sight of all records and of every chosen field in full, editing each field that goes back, creating and deleting if the sync may';
const COPY = 'on the base of the copy: schema.manage and access.manage';
/** Of either base. Anywhere else the sync is as unknown as none. */
const manages = { kind: 'permission', permissions: ['access.manage'], scope: 'baseId' } as const;
const keeps = { ...manages, also: `${SOURCE}; ${COPY}` } as const;
const all = '/api/v1/bases/:baseId/syncs';
const one = `${all}/:syncId` as const;

/** Tokens are refused: a sync opens a table to people that its rules don't know. */
export const syncRoutes = {
  listSyncs: { method: 'GET', path: all, summary: 'Syncs that bring a table into this base or out of it', guard: manages },
  readSyncOffer: {
    method: 'GET', path: '/api/v1/bases/:baseId/tables/:tableId/syncOffer', summary: 'What of this table could go along in a sync into another base, and which rights are missing',
    guard: { kind: 'permission', permissions: ['record.read'], scope: 'tableId' }, query: syncOfferSchema,
  },
  createSync: {
    method: 'POST', path: all, takes: 'large', summary: 'Make a new table in this base that is a copy of one in another base. The answer comes at once, the records follow',
    guard: { kind: 'permission', permissions: ['schema.manage', 'access.manage'], scope: 'baseId', also: SOURCE }, confirm: true, audit: 'createSync', body: createSyncSchema,
  },
  changeSync: { method: 'PATCH', path: one, takes: 'large', summary: 'Change what goes along, the conditions, and what may go back', guard: keeps, confirm: true, audit: 'changeSync', body: changeSyncSchema },
  pauseSync: { method: 'POST', path: `${one}/pause`, summary: 'Let it rest. Nothing is deleted', guard: manages, audit: 'pauseSync' },
  resumeSync: { method: 'POST', path: `${one}/resume`, summary: 'Let it go on. All records are compared once', guard: keeps, audit: 'resumeSync' },
  takeOverSync: {
    method: 'POST', path: `${one}/takeOver`, summary: 'Work with my rights from now on, together with the syncs it is linked to. One that rests goes on', guard: keeps, confirm: true, audit: 'takeOverSync',
  },
  compareSync: { method: 'POST', path: `${one}/compare`, summary: 'Compare all records now', guard: manages },
  linkSyncNames: {
    method: 'POST', path: `${one}/names`, summary: 'Link the names in a field of the copy to a table of the same base, new or not. The link follows them. Nothing goes to the source',
    guard: { ...keeps, also: `${SOURCE}; ${COPY}; in the linked table: sight of all records, and creating them if names may do so` }, audit: 'linkSyncNames', body: linkSyncNamesSchema,
  },
  unlinkSyncNames: { method: 'DELETE', path: `${one}/names/:fieldId`, summary: 'Let such a link follow no longer. It keeps what it has', guard: manages, audit: 'unlinkSyncNames' },
  endSync: { method: 'DELETE', path: one, summary: 'End it. The copy stays as an ordinary table', guard: manages, confirm: true, audit: 'endSync' },
  readSyncLog: { method: 'GET', path: `${one}/log`, summary: 'What it did and what went wrong, newest first', guard: manages, query: syncLogSchema },
} satisfies Record<string, Route>;
