import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@sharetable/shared';
import { SETTING_GROUPS, SETTING_TEXTS } from '../../src/admin/settingTexts.ts';

/** Has its own place, see `ListedSetting`. */
const listed = Object.keys(DEFAULT_SETTINGS).filter((key) => key !== 'askForUpdates').sort();
describe('setting texts', () => {
  it('has every setting of DEFAULT_SETTINGS with the same default, and no other', () => {
    expect(Object.keys(SETTING_TEXTS).sort()).toEqual(listed);
    for (const key of listed as (keyof typeof SETTING_TEXTS)[]) {
      const text = SETTING_TEXTS[key];
      expect(text.default).toBe(DEFAULT_SETTINGS[key]);
      expect(text.label).not.toBe('');
      expect(text.text).not.toBe('');
      if (text.kind === 'number') expect(text.min).toBeLessThan(text.max);
    }
  });
  it('groups every setting exactly once', () => {
    const grouped = SETTING_GROUPS.flatMap((group) => [...group.keys]).sort();
    expect(grouped).toEqual(listed);
  });
});
