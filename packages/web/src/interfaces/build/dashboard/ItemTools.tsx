import { t } from '@sharetable/shared';
import { Icon } from '../../../parts/Icon.tsx';
import styles from './ItemTools.module.css';
import type { Arranging } from './useArranging.ts';

/** On each item: a handle that moves it, and a corner that changes its size. */
export function ItemTools({ index, name, arranging: { onGrab, onPull, onKey } }: { index: number; name: string; arranging: Arranging }) {
  return (
    <>
      <button type="button" data-tools="" data-handle={index} className={styles['handle']} aria-label={t('Move {name}', { name })} aria-describedby="arranging-keys"
        title={t('Drag it, or use the arrow keys. With Shift they change the size.')} onPointerDown={onGrab(index)} onKeyDown={onKey(index)}><Icon name="drag" /></button>
      <span data-tools="" className={styles['corner']} title={t('Drag to change the size')} onPointerDown={onPull(index)} />
    </>
  );
}
