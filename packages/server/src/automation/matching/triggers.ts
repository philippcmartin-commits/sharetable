import type { FilterGroup, Id, Trigger, TriggerType } from '@sharetable/shared';
import type { WaitingEvent } from '../../data/automations/waiting.ts';

/** What a trigger can ask about the record of an event. */
interface Asked {
  automationId: Id<'automation'>;
  /** After the change. */ fits(filter: FilterGroup): boolean;
  /** Before the change, for a condition on this field. */ fitted(filter: FilterGroup, fieldId: Id<'field'>): boolean;
  isInView(tableId: Id<'table'>, viewId: Id<'view'>): boolean;
  /** Whether the record begins to fit what the trigger waits for. Remembers the answer. */ begins(): boolean;
}
type EventTrigger = Exclude<TriggerType, 'schedule'>;
type Starts<T extends Trigger> = (trigger: T, event: WaitingEvent, asked: Asked) => boolean;

const isMeant = (scope: 'topLevel' | 'replies' | 'all', { subject }: WaitingEvent): boolean => scope === 'all' || (scope === 'replies') === (subject?.isReply ?? false);

/** One entry for each kind of trigger. The table is checked before. */
const STARTS: { [T in EventTrigger]: Starts<Extract<Trigger, { type: T }>> } = {
  recordCreated: (_, { kind }) => kind === 'recordCreated',
  recordUpdated: ({ tableId, fieldIds, viewId }, { kind, changes }, { isInView }) =>
    kind === 'recordUpdated' && (fieldIds === 'all' || fieldIds.some((id) => id in changes)) && (viewId === null || isInView(tableId, viewId)),
  recordMatches: (_, __, { begins }) => begins(),
  recordEntersView: (_, __, { begins }) => begins(),
  // A new record has no value before, so its cells are filled in, not changed.
  cellChanged: ({ fieldId, from, to }, { kind, changes }, { fits, fitted }) =>
    kind === 'recordUpdated' && fieldId in changes && (from === null || fitted(from, fieldId)) && (to === null || fits(to)),
  formSubmitted: ({ formId }, { kind, subject }) => kind === 'recordCreated' && subject?.formId === formId,
  // A button names the automation it starts.
  buttonClicked: (_, { kind, subject }, { automationId }) => kind === 'buttonClicked' && subject?.automationId === automationId,
  commentCreated: ({ scope }, event) => event.kind === 'commentCreated' && isMeant(scope, event),
  reactionAdded: ({ scope, emoji }, event) => event.kind === 'reactionAdded' && isMeant(scope, event) && (emoji === null || event.subject?.emoji === emoji),
};

export type TableTrigger = Extract<Trigger, { type: EventTrigger }>;
/** The type of an entry follows from its key, which the compiler can't see here. */
export const startsWith = (trigger: TableTrigger, event: WaitingEvent, asked: Asked): boolean =>
  (STARTS[trigger.type] as Starts<TableTrigger>)(trigger, event, asked);
