import { clockIn, dayIn, locale, numberIn, t } from '@sharetable/shared';
import { isCellError } from './look.ts';
import type { Item, Look } from './look.ts';
import { withPercent, withSymbol } from './numerals.ts';

const UNNAMED = t('Unnamed record');
type DateLook = Extract<Look, { as: 'date' | 'dateTime' }>;
const amount = (value: number, least: number, most = least): string => numberIn(locale(), value, least, most);
function duration(seconds: number, format: 'h:mm' | 'h:mm:ss' | 'h:mm:ss.S'): string {
  const [step, digits] = format === 'h:mm' ? [60, 0] : format === 'h:mm:ss' ? [1, 0] : [0.1, 1];
  // In whole steps, so that 59.99 seconds become a full minute and not "0:60".
  const steps = Math.round(Math.abs(seconds) / step + 1e-9);
  const whole = steps * step;
  const [hours, minutes] = [Math.floor(whole / 3600 + 1e-9), Math.floor((whole / 60 + 1e-9) % 60)];
  const rest = Math.max(0, whole - hours * 3600 - minutes * 60);
  const tail = format === 'h:mm' ? '' : `:${rest.toFixed(digits).padStart(digits ? 4 : 2, '0')}`;
  return `${seconds < 0 && steps > 0 ? '-' : ''}${hours}:${String(minutes).padStart(2, '0')}${tail}`;
}
export const dayText = (value: string, format: DateLook['format'], zone?: string): string => dayIn(locale(), value, format, zone);
export const timeText = clockIn;

/** One value the way people read it. Also what goes to the clipboard, so another program can use it. */
export function textOf(item: Item, look: Look): string {
  if (isCellError(item)) return item.error === 'CIRCULAR' ? '#CIRCULAR' : '#ERROR';
  if (typeof item === 'object') return 'filename' in item ? item.filename : item.name || UNNAMED;
  if (typeof item === 'boolean') return item ? 'checked' : '' /* no text: it is copied and read again */;
  if (typeof item === 'string') {
    if (look.as === 'date') return dayText(item, look.format, look.timeZone);
    if (look.as === 'dateTime') return `${dayText(item, look.format, look.timeZone)} ${timeText(item, look.hour12, look.timeZone)}`.trimEnd();
    return item;
  }
  switch (look.as) {
    case 'number': return look.precision === null ? amount(item, 0, 10) : amount(item, look.precision);
    case 'currency': return withSymbol(amount(item, look.precision), look.symbol);
    case 'percent': return withPercent(amount(Number((item * 100).toPrecision(15)), look.precision));
    case 'duration': return duration(item, look.format);
    default: return String(item);
  }
}
