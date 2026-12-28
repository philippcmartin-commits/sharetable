import { expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@sharetable/shared';
import { settingChanges } from '../../src/admin/settingChanges.ts';

const current = { ...DEFAULT_SETTINGS, tokenRecordsPerHour: 5000, sessionIdleMinutes: 720, requireSecondFactor: false };
it('sends only what differs', () => {
  expect(settingChanges({ tokenRecordsPerHour: '5000', sessionIdleMinutes: '60', requireSecondFactor: 'true' }, current)).toEqual({ body: { sessionIdleMinutes: 60, requireSecondFactor: true }, wrong: {}, isAny: true });
  expect(settingChanges({ tokenRecordsPerHour: '05000', requireSecondFactor: 'false' }, current)).toEqual({ body: {}, wrong: {}, isAny: false });
});
it('never takes an emptied number for 0, although 0 is allowed there', () => {
  for (const empty of ['', ' ']) {
    const { body, wrong, isAny } = settingChanges({ tokenRecordsPerHour: empty }, current);
    expect([body, Object.keys(wrong), isAny]).toEqual([{}, ['tokenRecordsPerHour'], true]);
  }
  expect(settingChanges({ tokenRecordsPerHour: '0' }, current).body).toEqual({ tokenRecordsPerHour: 0 });
});
it('says what is possible for what is wrong', () => {
  const { wrong } = settingChanges({ sessionIdleMinutes: '4', sessionMaxHours: '1.5' }, current);
  expect(Object.keys(wrong)).toEqual(['sessionIdleMinutes', 'sessionMaxHours']);
  expect(wrong.sessionIdleMinutes).toMatch(/^Enter a whole number from 5 to 43.200\.$/);
});
