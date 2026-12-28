import { phrase } from '@sharetable/shared';
import type { AccessService, Id, MovingInRouteName } from '@sharetable/shared';
import { knownInWorkspace } from '../access/people.ts';
import type { AccessStore } from '../data/access/store.ts';
import type { Moving } from '../data/moving/moving.ts';
import { missing, notAllowed } from '../data/structure/request.ts';
import { FileAnswer } from '../http/answers.ts';
import type { HandlerInput, Handlers } from '../http/server.ts';
import type { DraftKey, Drafts } from '../moving/files/drafts.ts';
import { startImport } from '../moving/files/start.ts';
import { MOST_BYTES } from '../moving/zip/format.ts';
import type { Outgoing } from '../moving/zip/outgoing.ts';
import { readZip } from '../moving/zip/outgoing.ts';
import { sentFile } from './attachments.ts';
import { pathId } from './content.ts';
import type { ContentContext } from './content.ts';
import { needWhole } from './moving.ts';

interface MovingInContext extends ContentContext { access: Pick<AccessService, 'can'>; accessStore: AccessStore; moving: Moving; drafts: Drafts; outgoing: Outgoing; now(): Date }

export function movingInHandlers(context: MovingInContext): Pick<Handlers, MovingInRouteName> {
  const { access, accessStore, moving, drafts, outgoing, now } = context;
  /** The guard has checked `base.manage`. Tokens and "view as" don't get past it. */
  const person = ({ actor }: Pick<HandlerInput, 'actor'>): Id<'user'> => { if (actor.kind !== 'user' || actor.viewingAs) throw missing(); return actor.userId; };
  const key = (input: HandlerInput): DraftKey => ({ owner: person(input), workspaceId: pathId(input, 'workspaceId'), id: pathId(input, 'importId') });
  const numberIn = ({ params }: HandlerInput): number => Number(params['fileNumber']);
  const needPacking = (input: Pick<HandlerInput, 'actor' | 'door'>, baseId: Id<'base'>): Id<'user'> => {
    const userId = needWhole(context, input, baseId);
    if (!access.can(input.actor, 'export', { level: 'base', id: baseId }).allowed) throw notAllowed(phrase('Your role in this base does not allow you to export'));
    return userId;
  };
  return {
    beginImport: (input) => drafts.begin(person(input), pathId(input, 'workspaceId')),
    readImport: (input) => drafts.read(key(input)),
    addImportFile: (input) => drafts.add(key(input), () => sentFile(input, MOST_BYTES)),
    changeImportFile: (input) => drafts.change(key(input), numberIn(input), input.body),
    removeImportFile: (input) => drafts.remove(key(input), numberIn(input)),
    cancelImport: (input) => drafts.cancel(key(input)),
    async startImport(input) {
      const { actor, body } = input;
      const place = key(input);
      const need = (): void => { if (!access.can(actor, 'base.manage', { level: 'workspace', id: place.workspaceId }).allowed) throw notAllowed(phrase('Your role in this workspace does not allow you to make a base')); };
      const id = await startImport({ moving, drafts, now: () => now().toISOString() }, place, { body, need, mayMatch: (userId) => knownInWorkspace(accessStore, actor, place.workspaceId)(userId) });
      return moving.read(place.owner, id);
    },
    packBase(input) {
      const baseId = pathId(input, 'baseId');
      const userId = needPacking(input, baseId);
      input.note({ withFiles: input.body.withFiles });
      return moving.read(userId, outgoing.start({ baseId, userId, withFiles: input.body.withFiles, need: () => { needPacking(input, baseId); } }));
    },
    async readPackedBase(input) {
      const moveId = pathId(input, 'moveId');
      moving.read(person(input), moveId);
      const found = outgoing.find(moveId);
      needPacking(input, found.baseId);
      input.note({ moveId }, found.baseId);
      return new FileAnswer(await readZip(found));
    },
  };
}
