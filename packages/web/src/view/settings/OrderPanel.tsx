import { t } from '@sharetable/shared';
import type { Id, TableDescription } from '@sharetable/shared';
import { Button, IconButton } from '../../parts/Button.tsx';
import { Select } from '../../parts/Select.tsx';
import styles from './Settings.module.css';

type Order = { fieldId: Id<'field'>; direction: 'asc' | 'desc' }[];
/** Fields to sort or group by, the most important first. */
export function OrderPanel({ what, table, order, most, onChange }: { what: 'sort' | 'group'; table: TableDescription; order: Order; most: number; onChange: (order: Order) => void }) {
  const usable = table.fields.filter(({ type }) => type !== 'button');
  const free = usable.filter(({ id }) => !order.some(({ fieldId }) => fieldId === id));
  const [next] = free;
  return (
    <div className={styles['order']}>
      {order.length === 0 && <p>{what === 'sort' ? t('Records are in the order in which they were made.') : t('Records are not grouped.')}</p>}
      {order.map(({ fieldId, direction }, index) => {
        const field = usable.find(({ id }) => id === fieldId);
        const name = field?.name ?? t('A field that you can\'t see');
        return (
          <div key={fieldId} className={styles['row']}>
            <Select label={what === 'sort' ? t('Sort by') : t('Group by')} value={fieldId} disabled={!field} options={[[fieldId, name] as const, ...free.map((one) => [one.id,
              one.name] as const)]} onChange={(id) => { onChange(order.with(index, { fieldId: id, direction })); }} />
            <Select label={t('Direction of {name}', { name })} value={direction} options={[['asc', t('up|direction')], ['desc', t('down|direction')]]} onChange={(to) => { onChange(order.with(index, { fieldId, direction: to })); }} />
            <IconButton icon="up" label={t('{name} before the one above', { name })} disabled={index === 0} onClick={() => { onChange(order.toSpliced(index, 1).toSpliced(index - 1, 0, { fieldId, direction })); }} />
            <IconButton icon="cross" label={t('Remove {name}', { name })} onClick={() => { onChange(order.toSpliced(index, 1)); }} />
          </div>
        );
      })}
      <Button look="quiet" icon="plus" disabled={!next || order.length >= most} 
        onClick={() => { if (next) onChange([...order, { fieldId: next.id, direction: 'asc' }]); }}>{order.length === 0 ? t('Choose a field') : t('Then by')}</Button>
    </div>
  );
}
