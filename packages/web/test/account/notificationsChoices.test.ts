import { describe, expect, it } from 'vitest';
import type { Id, NotificationSettings } from '@sharetable/shared';
import {
  BASE_LEVELS, BASE_LEVEL_OPTIONS, EMAIL_CHOICES, EMAIL_HELP, GENERAL_LEVELS, timeZoneOptions, withBaseLevel,
} from '../../src/account/NotificationsChoices.ts';

const BASE_A = 'appAAAAAAAAAAAAAA' as Id<'base'>;
const BASE_B = 'appBBBBBBBBBBBBBB' as Id<'base'>;

describe('notification choices', () => {
  it('has the general levels, the four base levels and the email choices', () => {
    expect(GENERAL_LEVELS.map(([id]) => id)).toEqual(['mentions', 'following', 'off']);
    expect(BASE_LEVELS.map(([id]) => id)).toEqual(['mentions', 'following', 'all', 'off']);
    expect(BASE_LEVELS.find(([id]) => id === 'all')?.[1]).toBe('Every comment');
    expect(BASE_LEVEL_OPTIONS[0]).toEqual(['', 'As the general setting']);
    expect(BASE_LEVEL_OPTIONS.filter(([value]) => value !== '')).toHaveLength(4);
    expect(EMAIL_CHOICES.map(([id]) => id)).toEqual(['off', 'atOnce', 'daily']);
    expect(EMAIL_HELP.atOnce).toBe('About five minutes after the first news, everything about a record in one mail.');
    expect(EMAIL_HELP.daily).toBe('At 8 in the morning.');
  });

  it('puts the server time zone first and keeps a stored zone outside the list', () => {
    const options = timeZoneOptions(null);
    expect(options[0]).toEqual(['', 'Time zone of the server']);
    expect(options.some(([value, name]) => value === 'Europe/Berlin' && name === 'Europe/Berlin')).toBe(true);
    const kept = timeZoneOptions('Mars/Olympus');
    expect(kept[1]).toEqual(['Mars/Olympus', 'Mars/Olympus']);
    expect(kept).toHaveLength(options.length + 1);
  });

  it('sets a base level and takes it away again for null', () => {
    const settings: NotificationSettings = {
      general: 'mentions',
      bases: [{ baseId: BASE_A, level: 'following' }, { baseId: BASE_B, level: 'all' }],
      email: 'off',
      timeZone: null,
      emailPossible: false,
    };
    expect(withBaseLevel(settings, BASE_A, 'all').bases).toEqual([
      { baseId: BASE_A, level: 'all' }, { baseId: BASE_B, level: 'all' },
    ]);
    expect(withBaseLevel(settings, BASE_A, null).bases).toEqual([{ baseId: BASE_B, level: 'all' }]);
  });
});
