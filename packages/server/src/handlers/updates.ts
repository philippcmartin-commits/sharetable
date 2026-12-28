import type { AccessService, Id, InstalledVersion, Permission, Scope } from '@sharetable/shared';
import type { Accounts } from '../accounts/index.ts';
import { requirePermission } from '../accounts/permissions.ts';
import { missing } from '../data/structure/request.ts';
import { isInside } from '../data/structure/index.ts';
import type { HandlerInput, Handlers } from '../http/server.ts';
import type { News } from '../updates/news.ts';
import type { Updates } from '../updates/updates.ts';
import { gateFor } from './content.ts';
import type { ContentContext } from './content.ts';

interface UpdatesContext extends ContentContext {
  access: Pick<AccessService, 'can'>; accounts: Accounts; news: Pick<News, 'answer' | 'installedFor'>; updates: Pick<Updates, 'answer' | 'lookNow'>; /** null as well while an admin has switched this off. */ reportsTo(): string | null;
}
type Asking = Pick<HandlerInput, 'actor' | 'door'>;

/** `installedFor`: for the answer about the session. null: whoever has nothing but interfaces isn't told anything about the installation. */
export function updateHandlers(context: UpdatesContext): { handlers: Pick<Handlers, 'readNews' | 'readUpdates' | 'lookForUpdates'>; installedFor(asking: Asking): InstalledVersion | null } {
  const { store, access, accounts, news, updates } = context;
  const mayKnow = ({ actor, door }: Asking): boolean => {
    const may = (permission: Permission, scope: Scope | null): boolean => access.can(actor, permission, scope).allowed;
    return may('settings.manage', null) || may('users.manage', null) || isInside({ db: store.db }, { gate: gateFor(context, { actor, door }), may });
  };
  const mayManage = ({ actor, address }: HandlerInput): void => { requirePermission(accounts, { actor, address }, 'settings.manage'); };
  return {
    installedFor: (asking) => {
      const user = asking.actor.kind === 'user' && mayKnow(asking) ? accounts.data.users.byId(asking.actor.userId as Id<'user'>) : null;
      return user ? { ...news.installedFor(user.createdAt), reportsTo: context.reportsTo() } : null;
    },
    handlers: {
      readNews(input) { if (!mayKnow(input)) throw missing(); return news.answer; },
      readUpdates(input) { mayManage(input); return updates.answer; },
      lookForUpdates(input) { mayManage(input); return updates.lookNow(); },
    },
  };
}
