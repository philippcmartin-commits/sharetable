import { t } from '@toastable/shared';
import type { Read } from './editors/useWritten.ts';
import type { Look } from './look.ts';
import { momentOf } from './moments.ts';
import { parseDay, parseTime } from './parse.ts';

export type DateLook = Extract<Look, { as: 'date' | 'dateTime' }>;
const HAS_TIME = /^(.*\S)\s+(\d{1,2}(?:[:.]\d{2}\s*(?:[ap]\.?m?\.?)?|\s*[ap]\.?m\.?))$/i;
/** "25/12/2026", and with a time zone also "25/12/2026 14:30" or only the time. `day`: what counts if only a time is written. */
export function readDate(text: string, look: DateLook, day: string | null, old: string | null = null): Read {
  if (text.trim() === '') return { value: null };
  if (look.as === 'date') { const found = parseDay(text, look.format); return found ? { value: found } : { problem: t('This is not a date') }; }
  const today = Temporal.Now.plainDateISO(look.timeZone);
  const parts = HAS_TIME.exec(text.trim());
  const lone = parts ? null : /[:apm]/i.test(text) && !/[a-z]{3}/i.test(text) ? parseTime(text) : null;
  const wanted = parts ? parseDay(parts[1] ?? '', look.format, today) : lone ? day ?? today.toString() : parseDay(text, look.format, today);
  const time = parts ? parseTime(parts[2] ?? '') : lone ?? '00:00';
  const moment = wanted && time ? momentOf(wanted, time, look.timeZone, old) : null;
  return moment ? { value: moment } : { problem: t('This is not a date and time') };
}
