import { AppError } from '@sharetable/shared';
import type { AccessService, OverviewContent, OverviewServer, OverviewWorkspace, Settings } from '@sharetable/shared';
import { currentSettings } from '../accounts/index.ts';
import type { Accounts } from '../accounts/index.ts';
import { maySettings } from '../accounts/permissions.ts';
import { MOST_DAYS } from '../data/overview/activity.ts';
import type { OverviewCounts } from '../data/overview/counts.ts';
import { describeForOverview, sumOf, together } from '../data/overview/describe.ts';
import { livePlaces } from '../data/overview/places.ts';
import { Breaks } from '../data/moving/pace.ts';
import { opensBase } from '../data/structure/index.ts';
import type { Handlers } from '../http/server.ts';
import { gateFor } from './content.ts';
import type { ContentContext } from './content.ts';
import { hasWhole } from './moving.ts';
import { diskOf, lastGoodBackup, usedBy } from './status.ts';

interface OverviewContext extends ContentContext { access: Pick<AccessService, 'can' | 'canInTrash'>; accounts: Accounts; counts: OverviewCounts; dataFolder: string }

/** How far back the overview looks: 30 days, or as long as the server keeps what it counts. */
export const overviewDays = ({ historyDays, runHistoryDays }: Settings): { changes: number; runs: number } => ({ changes: Math.min(MOST_DAYS, historyDays), runs: Math.min(MOST_DAYS, runHistoryDays) });
/** null as soon as one of them isn't counted yet. */
const sumUp = (some: readonly (OverviewContent | null)[]): OverviewContent | null => (some.includes(null) ? null : together(some.filter((one) => one !== null)));

export function overviewHandlers(context: OverviewContext): Pick<Handlers, 'readOverview'> {
  const { store, access, accounts, counts, dataFolder } = context;
  const { db } = store;
  return {
    async readOverview(input) {
      const { actor, door } = input;
      if (actor.kind !== 'user' || actor.viewingAs) throw new AppError('notAllowed', 'The overview is only for yourself, not while you look as somebody else');
      const isManager = maySettings(accounts, actor.userId);
      const [counted, days, breaks] = [counts.ask(), overviewDays(currentSettings(accounts)), new Breaks()];
      const workspaces = new Map<string, OverviewWorkspace>();
      const [all, closed]: [(OverviewContent | null)[], (OverviewContent | null)[]] = [[], []];
      for (const place of livePlaces(db)) {
        // A base is judged and described without a break in between, each with a gate of its own.
        const isWhole = hasWhole(context, { actor, door }, place.id);
        const isOpen = isWhole || opensBase({ db }, { gate: gateFor(context, { actor, door }), may: (permission, scope) => access.can(actor, permission, scope).allowed }, place.id);
        if (isOpen) {
          const { id, name } = place.workspace;
          const workspace = workspaces.get(id) ?? { id, name, bases: [], incomplete: 0 };
          workspaces.set(id, workspace);
          if (isWhole) workspace.bases.push(describeForOverview(db, place, { counted, nowMs: store.nowMs, days: days.changes, seesTrashed: (table) => access.canInTrash(actor, 'access.manage', { level: 'table', id: table }) }));
          else workspace.incomplete += 1;
        }
        if (isManager) {
          const content = sumOf(db, counted, place.id);
          all.push(content);
          if (!isOpen) closed.push(content);
        }
        await breaks.maybe();
      }
      const server = (): OverviewServer => ({
        bases: all.length, content: sumUp(all), used: usedBy(db), disk: diskOf(dataFolder), lastBackup: lastGoodBackup(db), closed: { bases: closed.length, content: sumUp(closed) },
      });
      return {
        countedAt: { content: counted.content?.at ?? null, activity: counted.activity?.at ?? null }, isCounting: counted.isCounting, days,
        workspaces: [...workspaces.values()], ...(isManager ? { server: server() } : {}),
      };
    },
  };
}
