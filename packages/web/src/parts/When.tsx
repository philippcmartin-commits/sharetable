import { locale, t, tCount } from '@sharetable/shared';
const STEPS: readonly (readonly [Intl.RelativeTimeFormatUnit, number])[] = [['minute', 60], ['hour', 3600], ['day', 86_400]];
const relative = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' });
/** "5 minutes ago", and after a week the day. */
export function whenText(moment: string, now = Date.now()): string {
  const seconds = (now - Date.parse(moment)) / 1000;
  if (Number.isNaN(seconds)) return '';
  if (seconds < 60) return t('just now');
  const [unit, size] = STEPS.findLast(([, least]) => seconds >= least) ?? ['minute', 60];
  if (seconds < 7 * 86_400) return relative.format(-Math.floor(seconds / size), unit);
  const isThisYear = new Date(moment).getFullYear() === new Date(now).getFullYear();
  return new Date(moment).toLocaleDateString(locale(), { day: 'numeric', month: 'short', ...(isThisYear ? {} : { year: 'numeric' }) });
}
/** For a state that lasts, after "since": in German "3 Stunden" and not "vor 3 Stunden". English says the same as `whenText`. */
export function sinceText(moment: string, now = Date.now()): string {
  const minutes = Math.floor((now - Date.parse(moment)) / 60_000);
  if (Number.isNaN(minutes)) return '';
  if (minutes < 1) return t('just now|since');
  if (minutes < 60) return tCount(minutes, '{count} minute ago|since', '{count} minutes ago|since');
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return tCount(hours, '{count} hour ago|since', '{count} hours ago|since');
  const days = Math.floor(hours / 24);
  if (days === 1) return t('yesterday|since');
  return days < 7 ? tCount(days, '{count} day ago|since', '{count} days ago|since') : t('{day}|since', { day: whenText(moment, now) });
}
/** A day without a time, such as 2027-01-15. It is the same everywhere. */
export const Day = ({ of }: { of: string }) => <time dateTime={of}>{new Date(`${of}T00:00:00Z`).toLocaleDateString(locale(), { dateStyle: 'long', timeZone: 'UTC' })}</time>;
/** How long ago something was. The exact moment is shown when the pointer rests on it. */
export const When = ({ at, isSince = false }: { at: string; /** Stands after "since". */ isSince?: boolean }) =>
  <time dateTime={at} title={new Date(at).toLocaleString(locale(), { dateStyle: 'long', timeStyle: 'short' })}>{(isSince ? sinceText : whenText)(at)}</time>;
