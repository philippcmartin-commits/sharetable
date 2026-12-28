import { tCount } from '@sharetable/shared';
import type { AutomationAlert } from '@sharetable/shared';

export const alertText = ({ name, count }: Pick<AutomationAlert, 'name' | 'count'>): string => 
  tCount(count, 'Automation "{name}" failed', 'Automation "{name}" failed {count} times', { name });
const isSame = (one: AutomationAlert, other: AutomationAlert): boolean => one.automationId === other.automationId;
/** The alerts after something was read, in the same order. null: all of them. */
export const withAlertRead = (alerts: readonly AutomationAlert[], which: AutomationAlert | null): AutomationAlert[] =>
  alerts.map((one) => (one.unread && (!which || isSame(one, which)) ? { ...one, unread: false } : one));
/**
 * What stands above the records, and what below them. `loaded`: the alerts as the server sent them. What was unread then stays above until the
 * list is loaded again, so nothing jumps away under the pointer when it is marked as read.
 */
export function aroundRecords(alerts: readonly AutomationAlert[], loaded: readonly AutomationAlert[]): { above: AutomationAlert[]; below: AutomationAlert[] } {
  const { true: above = [], false: below = [] } = Object.groupBy(alerts, (one) => (loaded.some((before) => before.unread && isSame(before, one)) ? 'true' : 'false'));
  return { above, below };
}
