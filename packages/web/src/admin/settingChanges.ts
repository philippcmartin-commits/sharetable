import { locale, t } from '@sharetable/shared';
import type { Settings } from '@sharetable/shared';
import { SETTING_GROUPS, SETTING_TEXTS } from './settingTexts.ts';

/** What stands in the form, as text. Only settings that somebody touched are in it. */
export type SettingDrafts = Partial<Record<keyof Settings, string>>;
interface SettingChanges {
  /** What to send. */ body: Partial<Settings>;
  /** What can't be saved, and where, from top to bottom. */ wrong: Partial<Record<keyof Settings, string>>;
  /** Something differs from what is saved, also something wrong. */ isAny: boolean;
}
const number = new Intl.NumberFormat(locale());
const KEYS = SETTING_GROUPS.flatMap(({ keys }) => keys);

/** An emptied number is a change that can't be saved. It is never taken for 0, which would switch some limits off. */
export function settingChanges(drafts: SettingDrafts, current: Settings): SettingChanges {
  const body: Record<string, number | boolean> = {};
  const wrong: SettingChanges['wrong'] = {};
  for (const key of KEYS) {
    const draft = drafts[key];
    if (draft === undefined || draft === String(current[key])) continue;
    const setting = SETTING_TEXTS[key];
    if (setting.kind === 'bool') { body[key] = draft === 'true'; continue; }
    const value = draft.trim() === '' ? NaN : Number(draft);
    if (!Number.isInteger(value) || value < setting.min || value > setting.max) {
      wrong[key] = t('Enter a whole number from {least} to {most}.', { least: number.format(setting.min), most: number.format(setting.max) });
    } else if (value !== current[key]) body[key] = value;
  }
  return { body: body as Partial<Settings>, wrong, isAny: Object.keys(body).length + Object.keys(wrong).length > 0 };
}
