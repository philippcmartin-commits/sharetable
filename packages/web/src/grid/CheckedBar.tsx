import { t, tCount } from '@sharetable/shared';
import { Button, IconButton } from '../parts/Button.tsx';
import styles from './CheckedBar.module.css';

/** null: this person may not. */
interface Props { count: number; onAll: (() => void) | null; onDuplicate: (() => void) | null; onCopy: () => void; onDelete: (() => void) | null; onClear: () => void; /** Back to the grid. */ onLeave: () => void }
/** What can be done with the records that have a tick. It lies over the grid, which has room for it below its last line, so no row moves. */
export function CheckedBar({ count, onAll, onDuplicate, onCopy, onDelete, onClear, onLeave }: Props) {
  // The bar goes with the ticks, and then the focus would be nowhere.
  const then = (work: () => void) => (): void => { onLeave(); work(); };
  return (
    <div role="toolbar" aria-label={t('Chosen records')} className={styles['bar']} onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); onLeave(); } }}>
      <span className={styles['count']}>{tCount(count, '{count} chosen', '{count} chosen')}</span>
      {onAll && <Button look="quiet" icon="multiSelect" title={t('Choose all records')} onClick={then(onAll)}>{t('All')}</Button>}
      {onDuplicate && <Button look="quiet" icon="copy" title={tCount(count, 'Duplicate {count} record', 'Duplicate {count} records')} onClick={then(onDuplicate)}>{t('Duplicate')}</Button>}
      <Button look="quiet" icon="clipboard" title={tCount(count, 'Copy {count} record', 'Copy {count} records')} onClick={then(onCopy)}>{t('Copy')}</Button>
      {onDelete && <Button look="quiet" icon="trash" title={tCount(count, 'Delete {count} record', 'Delete {count} records')} onClick={then(onDelete)}>{t('Delete')}</Button>}
      <IconButton icon="cross" label={t('Take all ticks away')} onClick={then(onClear)} />
    </div>
  );
}
