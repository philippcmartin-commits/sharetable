import { duplicateBaseSchema, restoreSnapshotSchema, takeSnapshotSchema } from '../moving.ts';
import type { Route } from '../routeTypes.ts';

/** A snapshot has everything, also what rules hide. So `also`: nothing in the base may be hidden from the person or closed to them. */
const wholeBase = { kind: 'permission', permissions: ['access.manage'], scope: 'baseId', also: 'sight of every table, field and record' } as const;
const own = { kind: 'signedIn', why: 'only what the person started; somebody else’s is as unknown as none' } as const;
const all = '/api/v1/bases/:baseId/snapshots';
const move = '/api/v1/moves/:moveId';

export const movingRoutes = {
  listSnapshots: { method: 'GET', path: all, summary: 'Snapshots of a base, newest first', guard: wholeBase },
  takeSnapshot: { method: 'POST', path: all, summary: 'Take a snapshot. Answers at once with the work that goes on', guard: wholeBase, audit: 'takeSnapshot', body: takeSnapshotSchema },
  restoreSnapshot: {
    method: 'POST', path: `${all}/:snapshotId/restore`, summary: 'Make a new base of a snapshot, next to the old one. Answers at once with the work that goes on',
    guard: { ...wholeBase, also: 'sight of every table, field and record, and base.manage in the workspace' }, audit: 'restoreSnapshot', body: restoreSnapshotSchema,
  },
  duplicateBase: {
    method: 'POST', path: '/api/v1/bases/:baseId/duplicate', summary: 'Make a new base like this one next to it, with or without its records. Answers at once with the work that goes on',
    guard: { ...wholeBase, also: 'sight of every table, field and record, and base.manage in the workspace' }, audit: 'duplicateBase', body: duplicateBaseSchema,
  },
  removeSnapshot: { method: 'DELETE', path: `${all}/:snapshotId`, summary: 'Delete a snapshot for good', guard: wholeBase, confirm: true, audit: 'removeSnapshot' },
  readArrivalReport: {
    method: 'GET', path: '/api/v1/bases/:baseId/arrival', summary: 'What came along when this base was restored or moved in, and what did not',
    guard: { kind: 'permission', permissions: ['access.manage'], scope: 'baseId', also: 'sight of every table, field and record' },
  },
  listMoves: { method: 'GET', path: '/api/v1/workspaces/:workspaceId/moves', summary: 'Snapshots, restores and imports that the person started here, newest first', guard: own },
  readMove: { method: 'GET', path: move, summary: 'How far it is', guard: own },
  stopMove: { method: 'POST', path: `${move}/stop`, summary: 'Stop it. What was there of a new base is removed', guard: own, audit: 'stopMove' },
} satisfies Record<string, Route>;
