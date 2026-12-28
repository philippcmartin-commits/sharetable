import type { BodyOf, Id, SharingRouteName, ViewingPlan } from '@sharetable/shared';
import { readSharing, shareInterface, startPreview } from '../accounts/index.ts';
import type { Accounts } from '../accounts/index.ts';
import type { HandlerInput, Handlers } from '../http/server.ts';
import { pathId } from './content.ts';
import { watchedAccounts } from './watched.ts';

interface Place { baseId: Id<'base'>; interfaceId: Id<'interface'> }
interface Parts {
  accounts: Accounts; joinLink(secret: string): string | null; /** See `tablesByLink`. */ byLink(place: Place): Id<'table'>[]; mailsWait(): void;
  /** After the change is saved: open connections are judged anew. */ accessChanged(): void;
}

/** The window "Share" of an interface. */
export function sharingHandlers({ accounts, joinLink, byLink, mailsWait, accessChanged }: Parts): Pick<Handlers, SharingRouteName> {
  const place = (input: HandlerInput) => ({ baseId: pathId(input, 'baseId'), interfaceId: pathId(input, 'interfaceId') });
  const planOf = ({ role, client }: BodyOf<'planSharing'>): Omit<ViewingPlan, 'userId' | 'baseId' | 'interfaceId'> =>
    ({ role, groupId: client && 'id' in client.group ? client.group.id : null, limits: client?.limits ?? [] });
  return {
    readSharing(input) {
      const { inviting, ...now } = readSharing(accounts, input, place(input));
      return { ...now, byLink: byLink(place(input)), inviting: inviting && { ...inviting, canJoin: joinLink('') !== null } };
    },
    planSharing: (input) => accounts.changes.planned(input.actor, place(input), planOf(input.body)),
    previewSharing(input) { startPreview(watchedAccounts(accounts, input), input, { userId: null, ...place(input), ...planOf(input.body) }); accessChanged(); },
    shareInterface(input) {
      const link = shareInterface(watchedAccounts(accounts, input), input, place(input), input.body);
      if (link && input.body.byMail) mailsWait();
      accessChanged();
      return { invite: link && { ...link, joinLink: joinLink(link.secret) } };
    },
  };
}
