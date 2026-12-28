import type { AccessService, Id } from '@sharetable/shared';
import type { Holder } from '../data/syncs/rights.ts';
import type { HandlerInput, Handlers } from '../http/server.ts';
import type { SyncService } from '../syncs/service.ts';
import { gateFor, pathId } from './content.ts';
import type { ContentContext } from './content.ts';

interface SyncContext extends ContentContext { access: Pick<AccessService, 'can'>; syncs: SyncService }
type SyncHandlers = Pick<Handlers, 'listSyncs' | 'readSyncOffer' | 'createSync' | 'changeSync' | 'pauseSync' | 'resumeSync' | 'takeOverSync' | 'compareSync' | 'linkSyncNames' | 'unlinkSyncNames' | 'endSync' | 'readSyncLog'>;

/** The audit log names every table that is opened to another base. */
function noteAlong(input: Pick<HandlerInput, 'note'>, along: readonly { sourceTableId: Id<'table'> }[] = []): void {
  if (along.length > 0) input.note({ alongTableIds: along.map(({ sourceTableId }) => sourceTableId) });
}

export function syncHandlers(context: SyncContext): SyncHandlers {
  const { access, syncs } = context;
  const holder = (input: Pick<HandlerInput, 'actor' | 'door'>): Holder => ({ gate: gateFor(context, input), may: (permission, scope) => access.can(input.actor, permission, scope).allowed });
  const place = (input: Pick<HandlerInput, 'params'>): [Id<'base'>, Id<'sync'>] => [pathId(input, 'baseId'), pathId(input, 'syncId')];
  return {
    listSyncs: (input) => ({ syncs: syncs.list(holder(input), pathId(input, 'baseId')) }),
    readSyncOffer: (input) => syncs.offer(holder(input), { baseId: pathId(input, 'baseId'), tableId: pathId(input, 'tableId') }, input.query.into),
    createSync(input) { noteAlong(input, input.body.along); return syncs.create(holder(input), pathId(input, 'baseId'), input.body); },
    changeSync(input) { noteAlong(input, input.body.along); return syncs.change(holder(input), ...place(input), input.body); },
    pauseSync: (input) => syncs.pause(holder(input), ...place(input)),
    resumeSync: (input) => syncs.goOn(holder(input), ...place(input)),
    takeOverSync: (input) => syncs.takeOver(holder(input), ...place(input)),
    compareSync: (input) => syncs.compare(holder(input), ...place(input)),
    linkSyncNames: (input) => syncs.linkNames(holder(input), ...place(input), input.body),
    unlinkSyncNames: (input) => { syncs.unlinkNames(holder(input), ...place(input), pathId(input, 'fieldId')); },
    endSync: (input) => { syncs.end(holder(input), ...place(input)); },
    readSyncLog: (input) => syncs.log(gateFor(context, input), ...place(input), input.query.before),
  };
}
