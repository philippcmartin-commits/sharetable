import type { AccessService, Actor, Id, PeopleAnswer, Permission } from '@sharetable/shared';
import { allowSecret, createSecret, removeSecret, replaceSecret, shareSecret, stopSecret } from '../automation/secrets.ts';
import type { SecretsContext } from '../automation/secrets.ts';
import { allowedAddresses, setAllowed } from '../data/automations/allowedAddresses.ts';
import type { AllowedAddress } from '../data/automations/allowedAddresses.ts';
import { summariesOfSecrets } from '../data/automations/secretList.ts';
import type { SecretViewer } from '../data/automations/secretList.ts';
import { notFound } from '../http/params.ts';
import type { HandlerInput, Handlers } from '../http/server.ts';
import { pathId } from './content.ts';

type Name = 'listSecrets' | 'createSecret' | 'replaceSecret' | 'removeSecret' | 'shareSecret' | 'allowSecret' | 'stopSecret' | 'listAllowedAddresses' | 'setAllowedAddresses';
interface ScriptsContext extends SecretsContext {
  access: Pick<AccessService, 'can'>; /** Has `script.edit` in this base. */ isAuthor(userId: Id<'user'>, baseId: Id<'base'>): boolean;
  /** Whom somebody can choose in a base. */ people(actor: Actor, baseId: Id<'base'>): PeopleAnswer;
  /** What is missing in a script step is another thing now. */ automationsChanged(baseId: Id<'base'>): void;
}
const person = ({ actor }: { actor: Actor }): Id<'user'> => {
  if (actor.kind !== 'user') throw new Error('The route takes no tokens, so only people get here');
  return actor.userId;
};
const written = ({ host, port }: AllowedAddress): string => `${host.includes(':') ? `[${host}]` : host}:${port}`;

/** Secrets of a base, and the special addresses its scripts may reach. The audit log gets the ID of a secret and not its name, because whoever reads the log need not have access to the base. */
export function secretHandlers(context: ScriptsContext): Pick<Handlers, Name> {
  const { store, access } = context;
  const secretId = (input: Pick<HandlerInput, 'params'>): Id<'secret'> => pathId(input, 'secretId');
  /** Someone who manages the settings needs no role in the base, so the guard has not looked whether there is one. */
  const base = (input: Pick<HandlerInput, 'params'>): Id<'base'> => {
    const id = pathId(input, 'baseId');
    if (!store.memory.schema(id)) throw notFound();
    return id;
  };
  const viewerOf = (input: Pick<HandlerInput, 'actor' | 'params'>, baseId: Id<'base'>): SecretViewer => {
    const can = (permission: Permission): boolean => access.can(input.actor, permission, { level: 'base', id: baseId }).allowed;
    return {
      userId: person(input), writesScripts: can('script.edit'), managesAccess: can('access.manage'), seesAutomations: can('automation.edit'), isAuthor: (userId) => context.isAuthor(userId, baseId),
    };
  };
  const at = (input: Pick<HandlerInput, 'actor' | 'params'>) => {
    const baseId = pathId(input, 'baseId');
    return { ...context, baseId, viewer: viewerOf(input, baseId), people: () => context.people(input.actor, baseId) };
  };
  const changed = (input: Pick<HandlerInput, 'params'>): void => { context.automationsChanged(pathId(input, 'baseId')); };
  return {
    listSecrets(input) {
      const { baseId, viewer } = at(input);
      return { secrets: summariesOfSecrets(store.db, baseId, viewer) };
    },
    createSecret(input) {
      const id = createSecret(at(input), input.body, (made) => { input.note({ sharing: input.body.sharing }, made); });
      changed(input);
      return { id };
    },
    replaceSecret(input) { replaceSecret(at(input), secretId(input), input.body.value); changed(input); },
    removeSecret(input) { removeSecret(at(input), secretId(input)); changed(input); },
    shareSecret(input) {
      shareSecret(at(input), secretId(input), input.body, () => { input.note({ sharing: input.body }, secretId(input)); });
      changed(input);
    },
    allowSecret(input) {
      input.note({ automations: input.body.automations.map(({ id }) => id) }, secretId(input));
      allowSecret(at(input), secretId(input), input.body.automations);
      changed(input);
    },
    stopSecret(input) {
      stopSecret(at(input), secretId(input), input.body.automationId, (automations) => { input.note({ automations }, secretId(input)); });
      changed(input);
    },
    listAllowedAddresses: (input) => ({ addresses: allowedAddresses(store.db, base(input)) }),
    setAllowedAddresses(input) {
      const baseId = base(input);
      setAllowed(store.db, baseId, input.body.addresses, (before, after) => { input.note({ before: before.map(written), after: after.map(written) }); });
      return { addresses: allowedAddresses(store.db, baseId) };
    },
  };
}
