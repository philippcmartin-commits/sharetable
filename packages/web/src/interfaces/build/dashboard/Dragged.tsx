import { t } from '@toastable/shared';
import type { DashboardItem } from '@toastable/shared';
import { Icon } from '../../../parts/Icon.tsx';
import { Menu } from '../../../parts/Menu.tsx';
import { useBuilding } from '../building.ts';
import { newItem } from '../new/suggest.ts';
import { KINDS } from './AddItem.tsx';
import { shifted } from './lines.ts';
import type { Dragging, Kind } from './useDragging.ts';
import styles from './Dragged.module.css';

const wordsFor = (kind: Kind, item?: DashboardItem): string => item?.title.trim() || (KINDS.find(([one]) => one === kind)?.[1] ?? '');
/** What follows the pointer, and the question of which table something new is. */
export function Dragged({ dragging: { held, card, asking, tables, onAnswer, onNoAnswer } }: { dragging: Dragging }) {
  const { base, config } = useBuilding();
  const item = held?.from != null && config.type === 'dashboard' ? config.items[held.from] : undefined;
  return (
    <>
      {held?.phase === 'held' && (
        <div ref={card} aria-hidden="true" className={styles['card']} data-touch={held.isTouch || undefined} style={{ translate: shifted(held.start) }}>
          <Icon name={KINDS.find(([one]) => one === held.kind)?.[2] ?? 'drag'} /><span>{wordsFor(held.kind, item)}</span>
        </div>
      )}
      {asking && <Menu anchor={asking.anchor} label={t('Of which table')} onClose={onNoAnswer} items={tables.map((table) => (
        { label: table.name, icon: 'table', onSelect: () => { onAnswer(table); }, why: newItem(asking.kind, table, base) ? undefined : t('It has no field that makes groups.') }))} />}
    </>
  );
}
/** Where something new would stand, in its real size. An item that is moved shows that itself. */
export function Placeholder({ held }: { held: Dragging['held'] }) {
  if (!held || held.from !== null || held.place === null || !held.size) return null;
  const { size: { columns, height }, place: order } = held;
  const style = { order, height, gridColumnEnd: `span ${columns}` }; // no text
  return <div data-placeholder="" className={styles['placeholder']} style={style}>{held.phase !== 'held' && wordsFor(held.kind)}</div>;
}
