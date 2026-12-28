import { AppError, phrase } from '@sharetable/shared';
import type { AccessService, AllowedAddresses, BaserowRouteName, Id } from '@sharetable/shared';
import { knownInWorkspace } from '../access/people.ts';
import { importAddresses, setImportAddresses } from '../accounts/importAddresses.ts';
import type { Accounts } from '../accounts/index.ts';
import type { AccessStore } from '../data/access/store.ts';
import type { Moving } from '../data/moving/moving.ts';
import { missing, notAllowed } from '../data/structure/request.ts';
import type { HandlerInput, Handlers } from '../http/server.ts';
import { asValue } from '../language/said.ts';
import { lookAtBaserow } from '../moving/baserow/look.ts';
import { BaserowProblem } from '../moving/baserow/problem.ts';
import { readBaserow } from '../moving/baserow/read.ts';
import type { WebParts } from '../moving/baserow/read.ts';
import { originOf } from '../moving/baserow/server.ts';
import type { WorkPlace } from '../moving/files/place.ts';
import { pathId } from './content.ts';

interface BaserowContext { access: Pick<AccessService, 'can'>; accessStore: AccessStore; accounts: Accounts; moving: Moving; workPlace: WorkPlace; now(): Date; /** For tests. */ web?: WebParts }
/** A person waits for it, so it doesn't try for long. */
const [LOOK_SECONDS, LOOK_PATIENCE_SECONDS] = [90, 15];

export function baserowHandlers({ access, accessStore, accounts, moving, workPlace, now, web = {} }: BaserowContext): Pick<Handlers, BaserowRouteName> {
  /** The guard has checked `base.manage`. Tokens and "view as" don't get past it. */
  const person = ({ actor }: Pick<HandlerInput, 'actor'>): Id<'user'> => { if (actor.kind !== 'user' || actor.viewingAs) throw missing(); return actor.userId; };
  const looking = new Set<Id<'user'>>();
  const written = ({ host, port }: AllowedAddresses['addresses'][number]): string => `${host.includes(':') ? `[${host}]` : host}:${port}`;
  return {
    async lookAtBaserow(input) {
      const userId = person(input);
      if (looking.has(userId)) throw new AppError('alreadyRunning', 'You are looking at a Baserow server already. Wait until that is done');
      looking.add(userId);
      const signal = AbortSignal.timeout(LOOK_SECONDS * 1000);
      try {
        const { address, login, databaseId } = input.body;
        return await lookAtBaserow({ limits: { patienceSeconds: LOOK_PATIENCE_SECONDS }, ...web, address, login, allowed: importAddresses(accounts), signal }, databaseId ?? null);
      } catch (error) { throw signal.aborted ? new AppError('busy', 'This server takes too long to answer') : refusal(error); } finally { looking.delete(userId); }
    },
    async startBaserow(input) {
      const { actor, body: { address, login, databaseId, name, timeZone, matchPeople, fileHosts } } = input;
      const [userId, workspaceId] = [person(input), pathId(input, 'workspaceId')];
      const need = (): void => { if (!access.can(actor, 'base.manage', { level: 'workspace', id: workspaceId }).allowed) throw notAllowed(phrase('Your role in this workspace does not allow you to make a base')); };
      try { input.note({ server: originOf(address).host, fileHosts }); } catch (error) { throw refusal(error); }
      need();
      const room = await workPlace.room();
      try {
        const { id } = moving.unpack({
          workspaceId, userId, need, name: name ?? null, over: () => room.leave(),
          people: matchPeople ? { match: 'email', mayMatch: knownInWorkspace(accessStore, actor, workspaceId) } : { match: 'names' },
          from: (progress) => readBaserow({
            server: { address, login, allowed: importAddresses(accounts) }, databaseId, base: { name: name ?? null, timeZone: timeZone ?? 'UTC' }, fileHosts: fileHosts.map((host) => host.toLowerCase()), room, now: now().toISOString(), web,
          }, progress),
        });
        return moving.read(userId, id);
      } catch (error) { await room.leave(); throw error; }
    },
    listImportAddresses: () => ({ addresses: importAddresses(accounts) }),
    setImportAddresses: (input) => ({ addresses: setImportAddresses(accounts, input.body.addresses, (before, after) => { input.note({ before: before.map(written), after: after.map(written) }); }) }),
  };
}
const refusal = (error: unknown): unknown => (error instanceof BaserowProblem
  ? new AppError('invalidRequest', { text: '{problem}.', values: { problem: asValue(error.said) } }, { path: [error.kind === 'refused' ? 'login' : error.kind === 'gone' ? 'databaseId' : 'address'] })
  : error);
