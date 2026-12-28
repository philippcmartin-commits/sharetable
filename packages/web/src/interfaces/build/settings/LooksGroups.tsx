import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { TableDescription } from '@sharetable/shared';
import { FormError } from '../../../parts/FormError.tsx';
import { Select } from '../../../parts/Select.tsx';
import { Setting } from '../../../structure/settings/Setting.tsx';
import { CoverPanel, DatesPanel, StackPanel } from '../../../view/settings/BoardPanels.tsx';
import { ColorPanel } from '../../../view/settings/ColorPanel.tsx';
import { OrderPanel } from '../../../view/settings/OrderPanel.tsx';
import { useBuilding } from '../building.ts';
import type { OpenPart } from '../building.ts';
import type { Part } from '../draft/used.ts';
import { Group } from './Group.tsx';
import { LAYOUTS, asViewConfig, layoutLike } from './looks.ts';
import type { Layout } from './looks.ts';
import { useFollowed } from './useFollowed.ts';

type ListPart = Extract<Part, { layout: Layout }>;
interface Props { part: ListPart; table: TableDescription; change: OpenPart['change'] }
const HEIGHTS = [['short', t('Low|height')], ['medium', t('Medium|height')], ['tall', t('High|height')], ['extraTall', t('Very high|height')]] as const;

/** As a table, a board, a calendar or a gallery, and with which fields. */
export function LayoutGroup({ part: { layout }, table, change }: Props) {
  const { base } = useBuilding();
  const [missing, setMissing] = useState<string | null>(null);
  const setLayout = (next: Layout): void => { change(() => ({ layout: next }), t('the change of the layout')); };
  const choose = (as: Layout['as']): void => {
    const next = layoutLike(as, table, base);
    if (typeof next === 'string') { setMissing(next); return; }
    setMissing(null);
    setLayout(next);
  };
  const add = (changes: object): void => { setLayout({ ...layout, ...changes } as Layout); };
  const config = asViewConfig(layout);
  return (
    <Group id="layout" title={t('Layout')} brief={LAYOUTS.find(([as]) => as === layout.as)?.[1] ?? ''}>
      <Setting label={t('Show the records as')}><Select label={t('Show the records as')} value={layout.as} options={LAYOUTS} onChange={choose} /></Setting>
      <FormError>{missing}</FormError>
      {config.type === 'kanban' && <StackPanel table={table} config={config} onChange={add} />}
      {(config.type === 'kanban' || config.type === 'gallery') && <CoverPanel table={table} config={config} onChange={add} />}
      {config.type === 'calendar' && <DatesPanel base={base} table={table} config={config} onChange={add} />}
      {layout.as === 'grid' && (
        <>
          <Setting label={t('Groups')} plain><OrderPanel what="group" table={table} order={layout.group} most={3} onChange={(group) => { add({ group }); }} /></Setting>
          <Setting label={t('Height of the rows')}><Select label={t('Height of the rows')} value={layout.rowHeight} options={HEIGHTS} onChange={(rowHeight) => { add({ rowHeight }); }} /></Setting>
        </>
      )}
    </Group>
  );
}
/** The colour at the edge of each record. */
export function ColorsGroup({ part: { color }, table, change }: Props) {
  const { base } = useBuilding();
  const { turn, tell } = useFollowed(color, (next) => { change(() => ({ color: next }), t('the change of the colours'), 'color'); });
  return (
    <Group id="colors" title={t('Colours')} brief={color ? (color.by === 'option' ? t('By a choice') : t('By conditions')) : t('None|colours')}>
      <ColorPanel key={turn} base={base} table={table} color={color} onChange={tell} />
    </Group>
  );
}
