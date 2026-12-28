import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { DashboardItem, TableDescription } from '@sharetable/shared';
import { Button } from '../../../parts/Button.tsx';
import type { IconName } from '../../../parts/Icon.tsx';
import { Menu } from '../../../parts/Menu.tsx';
import { useBuilding } from '../building.ts';
import { newItem } from '../new/suggest.ts';
import { partsIn } from '../publish/given.ts';
import { ITEMS_MOST } from './arrange.ts';
import styles from './ItemTools.module.css';

const KINDS: readonly (readonly [DashboardItem['kind'], string, IconName])[] = [['number', t('Number'), 'number'], ['chart', t('Chart'), 'chart'], ['list', t('List'), 'rows'], ['text', t('Text'), 'text']];
/** Puts something on the dashboard. With several tables it asks which one is meant. */
export function AddItem({ onAdd }: { onAdd: (item: DashboardItem) => void }) {
  const { base, config } = useBuilding();
  const [asking, setAsking] = useState<{ anchor: Element; kind: DashboardItem['kind'] } | null>(null);
  const isFull = config.type === 'dashboard' && config.items.length >= ITEMS_MOST;
  const add = (kind: DashboardItem['kind'], table: TableDescription | null): void => { const item = newItem(kind, table, base); if (item) onAdd(item); };
  // The tables that are on the page already come first.
  const used = new Set(partsIn(config).map(({ source }) => source.tableId));
  const tables = base.tables.toSorted((a, b) => Number(used.has(b.id)) - Number(used.has(a.id)));
  return (
    <div role="group" aria-label={t('Add to the dashboard')} className={styles['add']}>
      <span>{t('Add')}</span>
      {KINDS.map(([kind, label, icon]) => (
        <Button key={kind} icon={icon} disabled={isFull || (kind !== 'text' && tables.length === 0)} aria-haspopup={kind !== 'text' && tables.length > 1 ? 'menu' : undefined}
          onClick={({ currentTarget }) => { if (kind === 'text' || tables.length < 2) add(kind, tables[0] ?? null); else setAsking({ anchor: currentTarget, kind }); }}>{label}</Button>
      ))}
      {isFull && <span>{t('A dashboard has room for {most} things.', { most: ITEMS_MOST })}</span>}
      {asking && <Menu anchor={asking.anchor} label={t('Of which table')} onClose={() => { setAsking(null); }} items={tables.map((table) => (
        { label: table.name, icon: 'table', onSelect: () => { add(asking.kind, table); }, why: newItem(asking.kind, table, base) ? undefined : t('It has no field that makes groups.') }))} />}
    </div>
  );
}
