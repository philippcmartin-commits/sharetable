import { list, t, tCount } from '@sharetable/shared';
import type { ArrivalReport, ComparedField, Counted, LeftOut } from '@sharetable/shared';

type What = LeftOut['what'];
/** How many of a kind. The order is that of the report: first what others depend on. */
const KINDS: Record<What, (count: number) => string> = {
  field: (count) => tCount(count, '{count} field', '{count} fields'),
  formula: (count) => tCount(count, '{count} formula', '{count} formulas'),
  view: (count) => tCount(count, '{count} view', '{count} views'),
  record: (count) => tCount(count, '{count} record', '{count} records'),
  value: (count) => tCount(count, '{count} value', '{count} values'),
  link: (count) => tCount(count, '{count} link', '{count} links'),
  file: (count) => tCount(count, '{count} file', '{count} files'),
  person: (count) => tCount(count, '{count} person', '{count} people'),
  automation: (count) => tCount(count, '{count} automation', '{count} automations'),
  step: (count) => tCount(count, '{count} step of an automation', '{count} steps of automations'),
  interface: (count) => tCount(count, '{count} interface', '{count} interfaces'),
  page: (count) => tCount(count, '{count} page', '{count} pages'),
  form: (count) => tCount(count, '{count} form', '{count} forms'),
  other: (count) => tCount(count, '{count} other thing', '{count} other things'),
};
const ORDER = Object.keys(KINDS) as What[];
export const COUNTED: Record<Counted, string> = {
  tables: t('Tables'), fields: t('Fields'), views: t('Views'), records: t('Records'), comments: t('Comments'), links: t('Links between records'),
  files: t('Files'), automations: t('Automations'), interfaces: t('Interfaces'), pages: t('Pages'),
};
export const kindText = (what: What, count: number): string => KINDS[what](count);

interface Reason { why: string; /** How often, which can be more than there are entries. */ count: number; entries: LeftOut[] }
export interface LeftGroup { what: What; count: number; entries: number; reasons: Reason[] }
/** By kind and then by reason, the most frequent reason first. */
export function groupLeft(left: readonly LeftOut[], how: LeftOut['how']): LeftGroup[] {
  const kinds = Map.groupBy(left.filter((one) => one.how === how), ({ what }) => what);
  return ORDER.flatMap((what) => {
    const all = kinds.get(what);
    if (!all) return [];
    const reasons = [...Map.groupBy(all, ({ why }) => why)].map(([why, entries]) => ({ why, count: timesOf(entries), entries })).sort((one, other) => other.count - one.count);
    return [{ what, count: timesOf(all), entries: all.length, reasons }];
  });
}
const timesOf = (entries: readonly LeftOut[]): number => entries.reduce((sum, { count }) => sum + count, 0);

/** Those that have all the words somewhere in their place or their reason. */
export function findLeft(left: readonly LeftOut[], text: string): readonly LeftOut[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return left;
  return left.filter(({ where, why }) => { const inside = `${where}\n${why}`.toLowerCase(); return words.every((word) => inside.includes(word)); });
}

/** Nothing if both sides have the same. */
export function differenceText({ there, here }: Pick<ArrivalReport['counts'][number], 'there' | 'here'>): string {
  if (there === here) return '';
  return here < there ? t('{count} fewer|difference', { count: there - here }) : t('{count} more|difference', { count: here - there });
}

/** The fields of which some records show another value, the most first, and those where only the writing is different. */
export function sortCompared(compared: readonly ComparedField[]): { different: ComparedField[]; written: ComparedField[]; same: number } {
  const different = compared.filter((field) => field.different > 0).sort((one, other) => other.different - one.different);
  const written = compared.filter((field) => field.different === 0 && field.rounded + field.otherForm > 0);
  return { different, written, same: compared.length - different.length - written.length };
}
export const writtenText = ({ rounded, otherForm }: Pick<ComparedField, 'rounded' | 'otherForm'>): string =>
  [rounded > 0 && t('{count} rounded in another way', { count: rounded }), otherForm > 0 && t('{count} the same day, time or yes and no, written in another way', { count: otherForm })].filter(Boolean).join(', ');

/** The whole report in a few words. */
export function summaryText({ left, more, compared, secrets }: Pick<ArrivalReport, 'left' | 'more' | 'compared' | 'secrets'>): string {
  const count = (how: LeftOut['how']): number => timesOf(left.filter((one) => one.how === how));
  const [missing, changed, different] = [count('missing'), count('changed'), sortCompared(compared).different.length];
  const parts = [
    ...(missing > 0 ? [tCount(missing, '{count} thing didn’t come along', '{count} things didn’t come along')] : []),
    ...(changed > 0 ? [tCount(changed, '{count} thing came along in another form', '{count} things came along in another form')] : []),
    ...(different > 0 ? [tCount(different, '{count} field shows other results', '{count} fields show other results')] : []),
    ...(secrets.length > 0 ? [tCount(secrets.length, '{count} secret has to be entered again', '{count} secrets have to be entered again')] : []),
  ];
  if (parts.length === 0) return more > 0 ? moreText(more) : t('Everything came along.');
  return `${list(parts)}.`;
}
export const moreText = (more: number): string => tCount(more, 'The list is full. {count} more entry had no place in it.', 'The list is full. {count} more entries had no place in it.');
