import { locale, t } from '@sharetable/shared';
import type { Counted, ParcelFileView } from '@sharetable/shared';

const moment = new Intl.DateTimeFormat(locale(), { dateStyle: 'long', timeStyle: 'short' });
/** The base, the program that wrote the file, and when. Anything can stand in a file, also a day that is none. */
export function fromText({ name, from: { program, readAt } }: Pick<ParcelFileView, 'name' | 'from'>): string {
  const at = Date.parse(readAt);
  const values = { name: name || t('without a name'), program: program || t('an unknown program') };
  return Number.isNaN(at) ? t('The base “{name}”, written by {program}.', values) : t('The base “{name}”, written by {program} on {at}.', { ...values, at: moment.format(at) });
}
/** "Tables: 2, Records: 40". Without what there is none of. */
export function countsIn(counts: ParcelFileView['counts'], names: Record<Counted, string>): string {
  const all = Object.entries({ ...names, people: t('People') }) as [Counted | 'people', string][];
  const text = all.flatMap(([what, called]) => { const count = counts[what] ?? 0; return count > 0 ? [t('{what}: {count}', { what: called, count })] : []; }).join(', ');
  return text && `${text}.`;
}
