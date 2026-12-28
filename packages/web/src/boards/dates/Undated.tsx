import { useEffect, useMemo, useRef, useState } from 'react';
import { locale, t } from '@sharetable/shared';
import type { BaseDescription, TableDescription, ViewDescription } from '@sharetable/shared';
import { columnsOf } from '../../grid/columns.ts';
import { IconButton } from '../../parts/Button.tsx';
import { createStore, useStore } from '../../state/store.ts';
import { TableData } from '../../table/TableData.ts';
import { NOT_OPENED } from '../../table/tableState.ts';
import { askFor } from '../../table/viewConfig.ts';
import type { ListConfig } from '../../table/viewConfig.ts';
import { Failed } from '../../parts/Loading.tsx';
import { Outdated } from '../../view/Outdated.tsx';
import type { CardLook } from '../cards/Card.tsx';
import { CardList } from '../cards/CardList.tsx';
import type { Cards } from '../cards/CardList.tsx';
import { withoutDate } from './range.ts';
import type { Dated } from './spans.ts';
import styles from './Undated.module.css';

const NUMBERS = new Intl.NumberFormat(locale());
/** Until the list is there. */
const NOTHING = createStore(NOT_OPENED);
interface Asked { base: BaseDescription; table: TableDescription; view: ViewDescription; config: ListConfig; search: string; dated: Dated }
/** The records of the view that have no start. A list of its own next to the one with the dates. */
export function useUndated({ base, table, view, config, search, dated }: Asked): { data: TableData; count: number } | null {
  const [data, setData] = useState<TableData | null>(null);
  useEffect(() => { const next = new TableData(base.id, table.id); setData(next); return () => { next.close(); }; }, [base.id, table.id]);
  const wish = useMemo(() => askFor(table, view, config, columnsOf(table, config.fields).map(({ field }) => field.id), search), [table, view, config, search]);
  useEffect(() => { data?.narrow(withoutDate(dated)); data?.show({ ...wish.ask, group: [], summaries: [] }, new Set([...wish.deciding, dated.start.field.id])); }, [data, wish, dated]);
  const { head } = useStore(data?.state ?? NOTHING);
  return data && { data, count: head?.count ?? 0 };
}
interface Props { undated: { data: TableData; count: number }; look: CardLook; canPlace: boolean; pending: ReadonlySet<string>; leaving: string | null; onClose: () => void }
/** The list at the side. From here a record is dragged to its day. */
export function Undated({ undated: { data, count }, look, canPlace, pending, leaving, onClose }: Props) {
  const { opened, head, error } = useStore(data.state);
  const [active, setActive] = useState<string | null>(null);
  const panel = useRef<HTMLElement>(null);
  const cards = useMemo((): Cards => ({ order: opened, count, at: (index) => data.at(index), indexOf: (id) => data.placeOf(id) }), [data, opened, count]);
  return (
    <section ref={panel} className={styles['side']} data-undated="" aria-label={t('Records without a date')}>
      <header><h2>{t('Without a date')}</h2><span>{NUMBERS.format(count)}</span><IconButton icon="cross" label={t('Close the list')} onClick={onClose} /></header>
      <Outdated data={data} />
      {!head && error !== null && <Failed error={error} onRetry={() => { void data.reopen(); }} />}
      <p>{!head ? '' : count === 0 ? t('Every record has a date.') : canPlace ? t('Drag a record to its day, or open its menu.') : t('Open a record to see all of it.')}</p>
      <CardList label={t('Records without a date')} cards={cards} look={look} active={active} onActive={setActive} pending={pending} leaving={leaving} onSeen={(from, to) => { data.want(from, to); }} />
    </section>
  );
}
