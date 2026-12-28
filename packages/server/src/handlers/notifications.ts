import { AppError } from '@sharetable/shared';
import type { AccessService, Id } from '@sharetable/shared';
import { baseNotifications, changeNotificationSettings, notificationSettings, recordNotifications, setBaseLevel, setRecordNotifications } from '../data/notifications/choices.ts';
import { countUnread, listInbox, markRead } from '../data/notifications/inbox.ts';
import type { ReadBudget } from '../data/query/budget.ts';
import { missing } from '../data/structure/request.ts';
import { opensBase } from '../data/structure/index.ts';
import type { HandlerInput, Handlers } from '../http/server.ts';
import { gateFor, pathId } from './content.ts';
import type { ContentContext } from './content.ts';

type Name = 'listInbox' | 'countInbox' | 'markRead' | 'readNotificationSettings' | 'updateNotificationSettings' | 'readBaseNotifications' | 'setBaseNotifications' | 'readRecordNotifications' | 'setRecordNotifications';
interface NotificationsContext extends ContentContext {
  access: Pick<AccessService, 'can'>;
  /** Tells the open screens of this person that their number changed. */ inboxChanged(userId: Id<'user'>): void;
  serverZone: string; reads: { budget: Pick<ReadBudget, 'take'> };
}
type Asking = Pick<HandlerInput, 'actor' | 'params' | 'door'>;

/** The inbox and the choices always belong to the signed-in person. While they view as somebody else, their own inbox is read with that person's eyes. */
export function notificationHandlers(context: NotificationsContext): Pick<Handlers, Name> {
  const { store, access } = context;
  const { db } = store;
  const opens = ({ actor }: Asking) => {
    const builder = { gate: gateFor(context, { actor, door: { via: 'base' } }), may: (...[permission, scope]: Parameters<Parameters<typeof opensBase>[1]['may']>) => access.can(actor, permission, scope).allowed };
    return (id: Id<'base'>): boolean => store.memory.schema(id) !== null && opensBase({ db }, builder, id);
  };
  const openBase = (input: Asking): Id<'base'> => {
    const id = pathId(input, 'baseId');
    if (!opens(input)(id)) throw missing();
    return id;
  };
  const settings = (input: Asking) => notificationSettings(db, personOf(input), opens(input));
  const place = (input: Asking) => ({ tableId: pathId(input, 'tableId'), recordId: pathId(input, 'recordId') });
  return {
    listInbox(input) {
      const gate = gateFor(context, input);
      const page = listInbox(store, gate, personOf(input), input.query.before);
      // Each has the name of a record. Whether the limit applies depends on the table, because exporting is a right per table.
      for (const [tableId, records] of Map.groupBy(page.records, (record) => record.tableId)) context.reads.budget.take(gate, tableId, records.length);
      return page;
    },
    countInbox: (input) => ({ unread: countUnread(store, gateFor(context, input), personOf(input)) }),
    markRead(input) {
      const unread = markRead(store, gateFor(context, input), personOf(input), input.body);
      context.inboxChanged(personOf(input));
      return { unread };
    },
    readNotificationSettings: settings,
    updateNotificationSettings(input) {
      changeNotificationSettings(db, personOf(input), input.body, { nowMs: store.nowMs, serverZone: context.serverZone });
      return settings(input);
    },
    readBaseNotifications: (input) => baseNotifications(db, personOf(input), openBase(input)),
    setBaseNotifications(input) {
      const baseId = openBase(input);
      setBaseLevel(db, personOf(input), baseId, input.body.level);
      return baseNotifications(db, personOf(input), baseId);
    },
    readRecordNotifications: (input) => recordNotifications(store, gateFor(context, input), personOf(input), place(input)),
    setRecordNotifications: (input) => setRecordNotifications(store, gateFor(context, input), personOf(input), place(input), input.body),
  };
}
function personOf({ actor }: Pick<HandlerInput, 'actor'>): Id<'user'> {
  if (actor.kind !== 'user') throw new AppError('notAllowed', 'Only people have notifications');
  return actor.userId;
}
