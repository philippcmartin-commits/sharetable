import type { Id, Reach, TableLinkRouteName } from '@toastable/shared';
import { hashSecret, newSecret } from '../accounts/index.ts';
import type { Accounts } from '../accounts/index.ts';
import * as links from '../data/viewLinks/index.ts';
import type { LinkContext } from '../data/viewLinks/index.ts';
import type { HandlerInput, Handlers } from '../http/server.ts';
import { pathId } from './content.ts';

interface TableLinkParts { context: LinkContext; accounts: Pick<Accounts, 'passwords'>; reach(): Reach | null; interfacesChanged(baseId: Id<'base'>): void }

/** Tables by link in one step (decision 034). */
export function tableLinkHandlers({ context, accounts, reach, interfacesChanged }: TableLinkParts): Pick<Handlers, TableLinkRouteName> {
  const place = (input: Pick<HandlerInput, 'actor' | 'params'>) => ({ actor: input.actor, baseId: pathId(input, 'baseId') });
  return {
    listTableLinks: (input) => ({ ...links.listTableLinks(context, place(input)), isAllowed: context.isAllowed(), mayAllowChanges: context.mayAllowChanges(), reach: reach() }),
    previewTableLink: (input) => links.previewTableLink(context, place(input), input.body),
    async createTableLink(input) {
      const { password, ...asked } = input.body;
      // Before a password is hashed, which takes a moment. When it is written, everything is asked once more.
      links.previewTableLink(context, place(input), previewed(asked));
      const passwordHash = password === null ? null : await accounts.passwords.hash(password);
      input.checkAgain();
      const secret = newSecret('view');
      const made = links.createTableLink(context, place(input), asked, { secretHash: hashSecret(secret), passwordHash }, (id, interfaceId) => {
        const { mayChange, mayCreate, mayDelete, expiresAt, tables } = asked;
        input.note({ interfaceId, tables: tables.map(({ tableId }) => tableId), hasEnd: expiresAt !== null, hasPassword: password !== null, mayChange, mayCreate, mayDelete }, id);
      });
      interfacesChanged(pathId(input, 'baseId'));
      return { ...made, secret };
    },
  };
}
const previewed = ({ name, tables, mayChange, mayCreate, mayDelete }: Parameters<typeof links.previewTableLink>[2]) => ({ name, tables, mayChange, mayCreate, mayDelete });
