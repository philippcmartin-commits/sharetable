import { t, tCount } from '@sharetable/shared';
import { conditionsIn } from '../../../table/viewConfig.ts';
import { Setting } from '../../../structure/settings/Setting.tsx';
import { Select } from '../../../parts/Select.tsx';
import { say } from '../../../parts/Toasts.tsx';
import { OrderPanel } from '../../../view/settings/OrderPanel.tsx';
import type { OpenPart } from '../building.ts';
import { useBuilding } from '../building.ts';
import type { Part } from '../draft/used.ts';
import { newItem, suggestPage, viewsFor } from '../new/suggest.ts';
import { Conditions } from './Conditions.tsx';
import { Group } from './Group.tsx';
import styles from './Settings.module.css';

/** Which records there are and in which order. */
export function RecordsGroup({ part, table, change }: OpenPart) {
  const { base, state: { view }, pages } = useBuilding();
  const { source } = part;
  const count = conditionsIn(source.filter).length;
  /** With another table nothing of the old settings fits, so it begins like a new one. */
  const begin = (tableId: string): void => {
    const next = base.tables.find(({ id }) => id === tableId);
    if (!next) return;
    if ('kind' in part && !newItem(part.kind, next, base)) { say(t('"{table}" has no field that makes groups.', { table: next.name }), { bad: true, topic: 'table' }); return; }
    change((now) => ('kind' in now ? asBefore(now, newItem(now.kind, next, base)) : { ...suggestPage({ kind: now.type, table: next, view: viewsFor(next)[0] ?? null }, view.name, base, pages),
      description: now.description }), t('another table'));
  };
  const isList = !('measure' in part);
  return (
    <Group id="records" title={t('Records')} brief={[table?.name ?? t('No table'), count > 0 && tCount(count, '{count} condition', '{count} conditions')].filter(Boolean).join(', ')}>
      <Setting label={t('Table')} hint={table ? undefined : t('The table was deleted, or you can\'t open it. Choose another one.')}>
        <Select<string> label={t('Table')} value={source.tableId} options={[...(table ? [] : [[source.tableId, t('Choose a table')] as const]), ...base.tables.map(({ id, name }) => [id,
          name] as const)]} onChange={begin} />
      </Setting>
      {table && (
        <Setting label={t('Only records where')} plain>
          <Conditions base={base} table={table} filter={source.filter} none={t('All records of the table are there.')} onChange={(filter) => { change((now) => ({ source: { ...now.source, filter } }),
            t('the change of the conditions'), 'filter'); }} />
        </Setting>
      )}
      {table && isList && (
        <Setting label={t('Order')} plain>
          <OrderPanel what="sort" table={table} order={source.sort} most={10} onChange={(sort) => { change((now) => ({ source: { ...now.source, sort } }), t('the change of the order')); }} />
        </Setting>
      )}
      <p className={styles['soft']}>{t('These are the real records. If you change one here, it changes for everybody.')}</p>
      {count > 0 && <p className={styles['soft']}>{t('Readers never see the other records, also not by searching.')}</p>}
    </Group>
  );
}
const asBefore = (now: Extract<Part, { kind: string }>, next: object | null): object => (next ? { ...next, width: now.width, height: now.height } : {});
