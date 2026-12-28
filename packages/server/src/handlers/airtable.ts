import { phrase } from '@sharetable/shared';
import type { AccessService, AirtableRouteName, Id } from '@sharetable/shared';
import { knownInWorkspace } from '../access/people.ts';
import type { AccessStore } from '../data/access/store.ts';
import type { Moving } from '../data/moving/moving.ts';
import { notAllowed } from '../data/structure/request.ts';
import type { Handlers } from '../http/server.ts';
import type { AirtableMoves } from '../moving/airtable/service.ts';
import { pathId } from './content.ts';

interface AirtableContext { access: Pick<AccessService, 'can'>; people: AccessStore; moving: Moving; airtable: AirtableMoves }

/** The token of Airtable only passes through here. It is in no answer, no note for the audit log and no error. */
export function airtableHandlers({ access, people, moving, airtable }: AirtableContext): Pick<Handlers, AirtableRouteName> {
  return {
    listAirtableBases: ({ body }) => airtable.bases(body.token),
    async lookAtAirtable({ body, note }) {
      note({ airtableBase: body.baseId });
      const look = await airtable.look(body);
      // Who has read what has to be clear later, also if nothing came of it.
      note({ airtableBase: body.baseId, name: look.base.name });
      return look;
    },
    importAirtable({ body: { comments, ...body }, actor, note, ...input }) {
      const workspaceId: Id<'workspace'> = pathId(input, 'workspaceId');
      const need = (): void => {
        if (actor.kind !== 'user' || actor.viewingAs || !access.can(actor, 'base.manage', { level: 'workspace', id: workspaceId }).allowed) throw notAllowed(phrase('Your role in this workspace does not allow you to make a base'));
      };
      need();
      const { userId } = actor as Extract<typeof actor, { kind: 'user' }>;
      note({ airtableBase: body.baseId, comments });
      const id = airtable.start({ ...body, name: body.name, withComments: comments, workspaceId, userId, need, mayMatch: (other) => knownInWorkspace(people, actor, workspaceId)(other) });
      return moving.read(userId, id);
    },
  };
}
