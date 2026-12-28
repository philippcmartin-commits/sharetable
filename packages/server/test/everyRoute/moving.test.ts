import { newId } from '@sharetable/shared';
import type { MovingRouteName } from '@sharetable/shared';
import { MARK } from './cast.ts';
import type { ActorName, Site } from './cast.ts';
import { everyRoute, inBase, own } from './matrix.ts';
import type { Case } from './matrix.ts';

/** One that this person started and that is over. */
function moveOf(actor: ActorName, { db, t }: Site): string {
  const id = newId('move');
  const who = (t.people as Partial<Record<ActorName, string>>)[actor] ?? null;
  db.prepare("INSERT INTO moves (id, kind, workspace_id, user_id, name, status, started_at, finished_at) VALUES (?, 'restore', ?, ?, 'Work', 'stopped', 't', 't')").run(id, t.workspace, who);
  return id;
}
const whole = inBase('owner', { reads: true });
const cases: Record<MovingRouteName, Case> = {
  listSnapshots: { expected: whole, request: (t) => [`/bases/${t.base}/snapshots`] },
  takeSnapshot: { expected: inBase('owner'), request: (t) => [`/bases/${t.base}/snapshots`, { name: `${MARK} Now` }] },
  // Whoever has a role on the base only can't make one next to it.
  restoreSnapshot: { expected: inBase('owner', { but: { owner: 'notAllowed' } }), request: (t) => [`/bases/${t.base}/snapshots/${t.snapshot}/restore`, {}] },
  duplicateBase: { expected: inBase('owner', { but: { owner: 'notAllowed' } }), request: (t) => [`/bases/${t.base}/duplicate`, {}] },
  removeSnapshot: { expected: inBase('owner'), request: (t) => [`/bases/${t.base}/snapshots/${t.snapshot}`] },
  readArrivalReport: {
    expected: whole,
    request(t, _actor, _send, { db }) {
      db.prepare('INSERT OR IGNORE INTO arrival_reports (base_id, report) VALUES (?, ?)').run(t.base, JSON.stringify({ left: [{ where: MARK, why: '' }] }));
      return [`/bases/${t.base}/arrival`];
    },
  },
  listMoves: { expected: own({ reads: true }), request: (t) => [`/workspaces/${t.workspace}/moves`] },
  // Whoever looks at the base as somebody else sees no work of either of them.
  readMove: { expected: { ...own({ reads: true }), viewingAs: 'notFound' }, request: (_t, actor, _send, site) => [`/moves/${moveOf(actor, site)}`] },
  stopMove: { alone: true, expected: own(), request: (_t, actor, _send, site) => [`/moves/${moveOf(actor, site)}/stop`] },
};
everyRoute(cases);
