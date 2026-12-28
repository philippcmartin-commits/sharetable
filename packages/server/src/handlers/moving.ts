import { AppError, phrase } from '@sharetable/shared';
import type { AccessService, Id, MovingRouteName, Scope } from '@sharetable/shared';
import type { Moving } from '../data/moving/moving.ts';
import { needWholeBase } from '../data/moving/snapshots/rights.ts';
import { prepared } from '../data/memory/statements.ts';
import { missing, notAllowed } from '../data/structure/request.ts';
import type { HandlerInput, Handlers } from '../http/server.ts';
import { gateFor, pathId } from './content.ts';
import type { ContentContext } from './content.ts';
import { copyName } from './duplicate.ts';

interface MovingContext extends ContentContext { access: Pick<AccessService, 'can'>; moving: Moving }
type Asking = Pick<HandlerInput, 'actor' | 'door'>;

/** A copy of a base has everything in it. Ask at once and again when the work is done, each time anew. */
export function needWhole(context: ContentContext & Pick<MovingContext, 'access'>, { actor, door }: Asking, baseId: Id<'base'>): Id<'user'> {
  const gate = gateFor(context, { actor, door });
  if (!gate.userId || !context.access.can(actor, 'access.manage', { level: 'base', id: baseId }).allowed) throw missing();
  needWholeBase(context.store, gate, baseId);
  return gate.userId;
}
/** The same question where a list leaves out what is not whole, instead of refusing. */
export function hasWhole(...asked: Parameters<typeof needWhole>): boolean {
  try { needWhole(...asked); return true; } catch (error) {
    if (error instanceof AppError) return false;
    throw error;
  }
}

export function movingHandlers(context: MovingContext): Pick<Handlers, MovingRouteName> {
  const { store, moving, access } = context;
  const needAll = (input: Asking, baseId: Id<'base'>): Id<'user'> => needWhole(context, input, baseId);
  const needMaking = ({ actor }: Asking, baseId: Id<'base'>): void => {
    const id = prepared(store.db, 'SELECT workspace_id FROM bases WHERE id = ?').get(baseId)?.['workspace_id'] as Id<'workspace'>;
    const scope: Scope = { level: 'workspace', id };
    if (!access.can(actor, 'base.manage', scope).allowed) throw notAllowed(phrase('Your role in this workspace does not allow you to make a base'));
  };
  return {
    listSnapshots(input) {
      const baseId = pathId(input, 'baseId');
      needAll(input, baseId);
      return { snapshots: moving.snapshots(baseId) };
    },
    takeSnapshot(input) {
      const baseId = pathId(input, 'baseId');
      const userId = needAll(input, baseId);
      // Its name stays out of the audit log, which people read who may not know the base.
      const { id } = moving.snapshot({ baseId, name: input.body.name, reason: 'person', userId, need: () => { needAll(input, baseId); } });
      return moving.read(userId, id);
    },
    restoreSnapshot(input) {
      const [baseId, snapshotId] = [pathId(input, 'baseId'), pathId(input, 'snapshotId')];
      const userId = needAll(input, baseId);
      input.note({ snapshotId });
      const { id } = moving.restore({ baseId, snapshotId, name: input.body.name, userId, need: () => { needAll(input, baseId); needMaking(input, baseId); } });
      return moving.read(userId, id);
    },
    duplicateBase(input) {
      const baseId = pathId(input, 'baseId');
      const need = (): Id<'user'> => { const userId = needAll(input, baseId); needMaking(input, baseId); return userId; };
      const userId = need();
      const name = input.body.name ?? copyName(String(prepared(store.db, 'SELECT name FROM bases WHERE id = ?').get(baseId)?.['name']));
      const { id } = moving.duplicate({ baseId, userId, name, withRecords: input.body.withRecords, need: () => { need(); } });
      return moving.read(userId, id);
    },
    async removeSnapshot(input) {
      const [baseId, snapshotId] = [pathId(input, 'baseId'), pathId(input, 'snapshotId')];
      needAll(input, baseId);
      input.note({ snapshotId });
      await moving.removeSnapshot(baseId, snapshotId);
    },
    readArrivalReport(input) {
      const baseId = pathId(input, 'baseId');
      needAll(input, baseId);
      return moving.report(baseId);
    },
    listMoves: (input) => ({ moves: moving.list(personOf(input), pathId(input, 'workspaceId')) }),
    readMove: (input) => moving.read(personOf(input), pathId(input, 'moveId')),
    stopMove: (input) => moving.stop(personOf(input), pathId(input, 'moveId')),
  };
}
/** Whoever looks at the app as somebody else starts nothing and sees no work of theirs. */
const personOf = ({ actor }: Asking): Id<'user'> | null => (actor.kind === 'user' && !actor.viewingAs ? actor.userId : null);
