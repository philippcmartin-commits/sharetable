import { describe, expect, it } from 'vitest';
import type { AutomationAlert } from '@sharetable/shared';
import { alertText, aroundRecords, withAlertRead } from '../../src/inbox/alerts.ts';

const alert = (id: string, unread: boolean, count = 1): AutomationAlert => ({ automationId: id, name: id, unread, count }) as unknown as AutomationAlert;
describe('alerts of automations', () => {
  it('say how often it failed', () => {
    expect(alertText({ name: 'Tidy up', count: 1 })).toBe('Automation "Tidy up" failed');
    expect(alertText({ name: 'Tidy up', count: 3 })).toBe('Automation "Tidy up" failed 3 times');
  });
  it('stay where they are when they are marked as read', () => {
    const loaded = [alert('a', true), alert('b', true), alert('c', false)];
    const now = withAlertRead(loaded, loaded[0] ?? null);
    expect(now.map(({ unread }) => unread)).toEqual([false, true, false]);
    const { above, below } = aroundRecords(now, loaded);
    expect([above.map(({ name }) => name), below.map(({ name }) => name)]).toEqual([['a', 'b'], ['c']]);
    expect(withAlertRead(loaded, null).some(({ unread }) => unread)).toBe(false);
  });
});
