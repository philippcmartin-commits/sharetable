import { t } from '@sharetable/shared';
import type { DashboardItem } from '@sharetable/shared';
import { Button, IconButton } from '../../../parts/Button.tsx';
import { useBuilding, usePart } from '../building.ts';
import type { OpenPart } from '../building.ts';
import type { Arranging } from '../dashboard/useArranging.ts';
import { AboutGroup, PagesGroup } from './AboutGroup.tsx';
import { ButtonsGroup } from './ButtonsGroup.tsx';
import { ChartGroup } from './ChartGroup.tsx';
import { ExtensionGroups } from './ExtensionGroups.tsx';
import { FieldsGroup } from './FieldsGroup.tsx';
import { Group } from './Group.tsx';
import { ItemGroup } from './ItemGroup.tsx';
import { ColorsGroup, LayoutGroup } from './LooksGroups.tsx';
import { OpenGroup } from './OpenGroup.tsx';
import { ReadersGroup } from './ReadersGroup.tsx';
import { RecordsGroup } from './RecordsGroup.tsx';
import styles from './Settings.module.css';

const ITEM_NAMES: Readonly<Record<DashboardItem['kind'], string>> = { number: t('Number'), chart: t('Chart'), list: t('List'), text: t('Text') };
/** The settings of the page, or of the item that is chosen on a dashboard. */
export function SettingsPanel({ arranging, onClose }: { arranging: Arranging; onClose: () => void }) {
  const { state: { view }, config, item, choose } = useBuilding();
  const open = usePart();
  const items = config.type === 'dashboard' ? config.items : [];
  const chosen = item === null ? undefined : items[item];
  return (
    <div className={styles['panel']}>
      <header className={styles['head']}>
        {chosen && <IconButton icon="left" label={t('Back to the settings of the page')} onClick={() => { choose(null); }} />}
        <h2>{chosen ? chosen.title.trim() || ITEM_NAMES[chosen.kind] : t('Page')}</h2>
        <IconButton icon="cross" label={t('Close the settings')} onClick={onClose} />
      </header>
      {chosen && item !== null ? <ItemGroup item={chosen} index={item} count={items.length} arranging={arranging} /> : <AboutGroup name={view.name} />}
      {config.type === 'overview' && <PagesGroup config={config} />}
      {config.type === 'extension' && <ExtensionGroups config={config} />}
      {config.type === 'dashboard' && !chosen && <Items items={items} onChoose={choose} />}
      {open && <PartGroups key={item} {...open} />}
    </div>
  );
}
function Items({ items, onChoose }: { items: readonly DashboardItem[]; onChoose: (item: number) => void }) {
  return (
    <Group id="layout" title={t('On the dashboard')} brief={String(items.length)}>
      <p className={styles['soft']}>{items.length > 0 ? t('Choose something to change it. Drag it by its handle to move it, and at its corner to change its size.')
        : t('Nothing yet. Add something above the page.')}</p>
      {items.map((item, index) => <div key={index} className={styles['row']}><Button look="quiet" onClick={() => { onChoose(index); }}>{item.title.trim() || ITEM_NAMES[item.kind]}</Button></div>)}
    </Group>
  );
}
/** Everything about records. Without its table there is only the choice of another one. */
function PartGroups(open: OpenPart) {
  const { part, table, change } = open;
  const isChart = 'groupBy' in part;
  const isNumber = 'measure' in part && !isChart;
  return (
    <>
      <RecordsGroup {...open} />
      {table && 'measure' in part && <ChartGroup part={part} table={table} change={change} />}
      {table && !isNumber && <FieldsGroup {...open} mayEdit={!isChart} hint={isChart
        ? t('A click on a group shows its records with these fields. Without the field that makes the groups nobody can open them.') : t('Readers get these fields and no others.')} />}
      {table && 'layout' in part && <LayoutGroup part={part} table={table} change={change} />}
      {table && 'layout' in part && <ColorsGroup part={part} table={table} change={change} />}
      {table && !('measure' in part) && <ReadersGroup part={part} table={table} change={change} />}
      {table && 'buttons' in part && <ButtonsGroup part={part} table={table} change={change} />}
      {table && !isNumber && !('type' in part && part.type === 'record') && <OpenGroup part={part} table={table} change={change} />}
    </>
  );
}
