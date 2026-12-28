import { useMemo, useState } from 'react';
import { t } from '@sharetable/shared';
import type { FieldDescription } from '@sharetable/shared';
import { isWritable } from '../../fields/fieldTypes.ts';
import { useStore } from '../../state/store.ts';
import type { Stretch } from '../../table/stretches.ts';
import type { Known } from '../../table/TableData.ts';
import type { OpenTable } from '../../view/useOpenTable.ts';
import { pendingRecords } from '../../table/pendingRecords.ts';
import type { BoardActions } from '../useBoard.ts';
import { dayName } from './names.ts';
import { moved, resized, spanOf } from './spans.ts';
import type { Dated, Placed, Span } from './spans.ts';

/** More than anybody can look at, and as many as the server tells news about. */ export const MOST_SHOWN = 5000;
export interface DatedItem { id: string; record: Known; span: Span; /** In the list, which can have an order of its own. */ place: number }
export type Change = 'move' | 'start' | 'end';
/** What this person may do with the dates. */ export type Can = Record<Change, boolean>;
type Values = Readonly<Record<string, string>>;

const daysText = (first: number, last: number): string => (first === last ? dayName(first, 'whole') : `${dayName(first, 'short')} – ${dayName(last, 'short')}`);
export const spanText = ({ first, last, state }: Span): string =>
  (state === 'reversed' ? t('{days}, the end is before the start', { days: daysText(first, last) }) : daysText(first, last));
function canChange({ start, end }: Dated): Can {
  const can = (one: FieldDescription | undefined): boolean => one !== undefined && isWritable(one);
  return { move: can(start.field) && (!end || can(end.field)), start: can(start.field) && end !== null, end: can(end?.field) };
}
const valuesOf = ({ start, end }: Dated, placed: Placed): Values => ({
  ...(placed.start === undefined ? {} : { [start.field.id]: placed.start }), ...(placed.end === undefined || !end ? {} : { [end.field.id]: placed.end }),
});
/** In the order in which they are drawn: what begins first, and of those the longest, so that long bars stay together. */
export const inOrder = (one: DatedItem, other: DatedItem): number =>
  one.span.first - other.span.first || other.span.last - one.span.last || (one.span.start < other.span.start ? -1 : one.span.start > other.span.start ? 1 : one.id < other.id ? -1 : 1);

/**
 * The records of a view with their days. Own changes count at once: what is dragged (`preview`), and what is on its way to the server (see
 * `OwnValues`), so that several quick key presses build on each other. `part`: only these places, for a list of which the rest isn't loaded.
 */
export function useDates({ data, changes }: OpenTable, dated: Dated, actions: BoardActions, nameOf: (fields: Record<string, unknown>) => string, part?: Stretch) {
  const { head, version, opened, isOpening } = useStore(data.state);
  const { pending } = useStore(changes.state);
  const waiting = useMemo(() => pendingRecords(pending), [pending]);
  const [preview, setPreview] = useState<{ id: string; placed: Placed } | null>(null);
  const can = useMemo(() => canChange(dated), [dated]);
  /** Of values as they were loaded. A list arrives in parts, and each would mean to calculate thousands again. */
  const spans = useMemo(() => ({ dated, known: new WeakMap<Known['fields'], Span | null>() }), [dated]);
  const spanNow = (record: Known): Span | null => {
    if (preview?.id === record.id) return spanOf({ ...record.fields, ...valuesOf(dated, preview.placed) }, dated);
    let span = spans.known.get(record.fields);
    if (span === undefined) { span = spanOf(record.fields, dated); spans.known.set(record.fields, span); }
    return span;
  };
  const [from, to] = part ?? [0, MOST_SHOWN];
  const count = Math.min(head?.count ?? 0, to);
  const items = useMemo(() => {
    const found: DatedItem[] = [];
    for (let place = from; place < count; place += 1) {
      const record = data.at(place);
      const span = record && spanNow(record);
      if (span) found.push({ id: record.id, record, span, place });
    }
    return found.sort(inOrder);
  }, [data, version, opened, from, count, preview, dated]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Saves new dates. false: it failed, and everything is as before. */
  const place = async (record: Known, placed: Placed): Promise<boolean> => {
    const values = valuesOf(dated, placed);
    setPreview(null);
    const next = spanOf({ ...record.fields, ...values }, dated);
    const edit = { id: record.id, fields: values, ...(waiting.has(record.id) ? {} : { ifRevision: record.revision }) };
    const isSaved = await actions.attempt(() => changes.edit([edit], { label: t('Change dates of {name}|change', { name: nameOf(record.fields) }), shown: () => values }));
    if (isSaved && next) actions.announce(t('{where}: {message}', { where: nameOf(record.fields), message: spanText(next) }));
    return isSaved;
  };
  /** What a change by so many days makes of a record. null: it isn't possible. */
  const changed = ({ span }: Pick<DatedItem, 'span'>, what: Change, days: number): Placed | null => {
    if (!can[what] || days === 0) return null;
    return what === 'move' ? moved(span, days, dated) : resized(span, what, days, dated);
  };
  return { items, can, place, changed, preview, setPreview, isOpening, isCut: !part && (head?.count ?? 0) > MOST_SHOWN, total: head?.count ?? 0, waiting };
}
export type Dates = ReturnType<typeof useDates>;
