import { t } from '@sharetable/shared';
import type { EmailChoice, GeneralLevel, Id, NotificationLevel, NotificationSettings } from '@sharetable/shared';

/** The general levels, in the order they are shown. */
export const GENERAL_LEVELS: readonly (readonly [GeneralLevel, string])[] = [
  ['mentions', t('Mentions, replies and records given to me')],
  ['following', t('Also comments on records I follow')],
  ['off', t('Nothing')],
];

/** The four levels a base may have of its own. */
export const BASE_LEVELS: readonly (readonly [NotificationLevel, string])[] = [
  ['mentions', t('Mentions, replies and records given to me')],
  ['following', t('Also comments on records I follow')],
  ['all', t('Every comment')],
  ['off', t('Nothing')],
];

export const BASE_LEVEL_OPTIONS: readonly (readonly [string, string])[] = [
  ['', t('As the general setting')],
  ...BASE_LEVELS.map(([level, name]): readonly [string, string] => [level, name]),
];

export const EMAIL_CHOICES: readonly (readonly [EmailChoice, string])[] = [
  ['off', t('Off')],
  ['atOnce', t('At once')],
  ['daily', t('Once a day')],
];

export const EMAIL_HELP: Partial<Record<EmailChoice, string>> = {
  atOnce: t('About five minutes after the first news, everything about a record in one mail.'),
  daily: t('At 8 in the morning.'),
};

const ZONES: readonly string[] = Intl.supportedValuesOf('timeZone');

/** `null`: the time zone of the server. A stored zone outside the list is kept so the value still shows. */
export function timeZoneOptions(current: string | null): readonly (readonly [string, string])[] {
  const zones = current !== null && !ZONES.includes(current) ? [current, ...ZONES] : ZONES;
  return [['', t('Time zone of the server')], ...zones.map((zone): readonly [string, string] => [zone, zone])];
}

/** The optimistic settings after one base gets another level. null: no level of its own any more. */
export function withBaseLevel(settings: NotificationSettings, baseId: Id<'base'>, level: NotificationLevel | null): NotificationSettings {
  const bases = level === null
    ? settings.bases.filter((base) => base.baseId !== baseId)
    : settings.bases.map((base) => (base.baseId === baseId ? { ...base, level } : base));
  return { ...settings, bases };
}
