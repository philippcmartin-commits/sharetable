import { useState } from 'react';
import type { ReactNode } from 'react';
import { t, tCount } from '@toastable/shared';
import type { BaseDescription, TableDescription } from '@toastable/shared';
import type { GridConfig } from '../../grid/columns.ts';
import { FilterEditor } from '../../filter/FilterEditor.tsx';
import { Button } from '../../parts/Button.tsx';
import type { IconName } from '../../parts/Icon.tsx';
import { Popover } from '../../parts/Popover.tsx';
import { conditionsIn, groupOf } from '../../table/viewConfig.ts';
import type { ListConfig } from '../../table/viewConfig.ts';
import { CoverPanel, DatesPanel, StackPanel } from './BoardPanels.tsx';
import { ColorPanel } from './ColorPanel.tsx';
import { FieldsPanel } from './FieldsPanel.tsx';
import { OrderPanel } from './OrderPanel.tsx';
import styles from './Settings.module.css';

const HEIGHTS: [GridConfig['rowHeight'], string][] = [['short', t('Low|height')], ['medium', t('Medium|height')], ['tall', t('High|height')], ['extraTall', t('Very high|height')]];
/** One button for each thing that can be set in a view, with the number of what is set. */
export function ViewSettings({ base, table, config, onChange }: { base: BaseDescription; table: TableDescription; config: ListConfig; onChange: (changes: Partial<ListConfig>) => void }) {
  const [open, setOpen] = useState<{ name: string; anchor: Element } | null>(null);
  const change = (changes: Partial<GridConfig>): void => { onChange(changes as Partial<ListConfig>); };
  const hidden = config.fields.filter(({ fieldId, hidden: isHidden }) => isHidden && fieldId !== table.primaryFieldId && table.fields.some(({ id }) => id === fieldId)).length;
  const canGroup = config.type === 'grid' || config.type === 'timeline';
  const group = groupOf(config);
  const setBoard = onChange as (changes: object) => void;
  const buttons: { name: string; icon: IconName; count: number; /** Instead of the number. */ said?: string; panel: () => ReactNode }[] = [
    ...(config.type === 'kanban' ? [{ name: t('Stacks'), icon: 'kanban' as const, count: 0, panel: () => <StackPanel table={table} config={config} onChange={setBoard} /> }] : []),
    ...(config.type === 'calendar' || config.type === 'timeline' ? [{
      name: t('Dates|view'), icon: 'calendar' as const, count: 0, panel: () => <DatesPanel base={base} table={table} config={config} onChange={setBoard} />,
    }] : []),
    ...(config.type === 'kanban' || config.type === 'gallery' ? [{ name: t('Cover'), icon: 'gallery' as const, count: 0, panel: () => <CoverPanel table={table} config={config} onChange={setBoard} /> }] : []),
    { name: t('Fields'), icon: 'eye', count: hidden, said: tCount(hidden, '{count} hidden', '{count} hidden'), panel: () => <FieldsPanel base={base} table={table} fields={config.fields} onChange={(fields) => { change({ fields }); }} /> },
    { name: t('Filter'), icon: 'filter', count: conditionsIn(config.filter).length, panel: () => <FilterEditor base={base} table={table} mayUseMe filter={config.filter} onChange={(filter) => { change({ filter }); }} /> },
    ...(canGroup ? [{ name: t('Group|verb'), icon: 'group' as const, count: group.length, panel: () => <OrderPanel what="group" table={table} order={group} most={3} onChange={(next) => { change({ group: next }); }} /> }] : []),
    { name: t('Sort|verb'), icon: 'sort', count: config.sort.length, panel: () => <OrderPanel what="sort" table={table} order={config.sort} most={10} onChange={(sort) => { change({ sort }); }} /> },
    { name: t('Colour'), icon: 'palette', count: config.color ? 1 : 0, said: t('on|state'), panel: () => <ColorPanel base={base} table={table} color={config.color} onChange={(color) => { change({ color }); }} /> },
    ...(config.type === 'grid' ? [{ name: t('Height'), icon: 'rows' as const, count: 0, panel: () => (
      <fieldset className={styles['heights']}>
        <legend className="unseen">{t('Height of the rows')}</legend>
        {HEIGHTS.map(([id, name]) => <label key={id}><input type="radio" name="height" checked={config.rowHeight === id} onChange={() => { change({ rowHeight: id }); }} />{name}</label>)}
      </fieldset>
    ) }] : []),
  ];
  const now = buttons.find(({ name }) => name === open?.name);
  return (
    <div role="toolbar" aria-label={t('Settings of the view')} className={styles['bar']}>
      {buttons.map(({ name, icon, count, said }) => (
        <Button key={name} look="quiet" icon={icon} aria-expanded={open?.name === name} aria-haspopup="dialog" onClick={(event) => { setOpen({ name, anchor: event.currentTarget }); }}>
          <span className={styles['name']}>{name}</span>{count > 0 && <span className={styles['count']}>{said ?? count}</span>}
        </Button>
      ))}
      {open && now && <Popover anchor={open.anchor} label={now.name} onClose={() => { setOpen(null); }}><div className={styles['panel']}>{now.panel()}</div></Popover>}
    </div>
  );
}
