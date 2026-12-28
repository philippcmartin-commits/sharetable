import { locale, t } from '../../../shared/src/language/speech.ts';

const DAY = 86_400_000;
const dayOf = (moment: Date): number => new Date(moment.getFullYear(), moment.getMonth(), moment.getDate()).getTime();

/** "today, 09:12", "yesterday, 09:12", and before that the day. '' if nobody can say it. */
export function whenText(at: string, now = new Date()): string {
  const moment = new Date(at);
  if (Number.isNaN(moment.getTime())) return '';
  // Rounded, because a day can have 23 or 25 hours.
  const days = Math.round((dayOf(now) - dayOf(moment)) / DAY);
  const day = days === 0 || days === 1 ? new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' }).format(-days, 'day') : moment.toLocaleDateString(locale(), { dateStyle: 'medium' });
  return t('{day}, {time}', { day, time: moment.toLocaleTimeString(locale(), { timeStyle: 'short' }) });
}

const UNITS = [['gigabyte', 1e9], ['megabyte', 1e6], ['kilobyte', 1e3]] as const;
/** In steps of a thousand, as disks are sold. */
export function sizeText(bytes: number): string {
  const [unit, size] = UNITS.find(([, least]) => bytes >= least) ?? ['kilobyte', 1e3];
  return new Intl.NumberFormat(locale(), { style: 'unit', unit, maximumFractionDigits: bytes / size < 10 ? 1 : 0 }).format(bytes / size);
}
