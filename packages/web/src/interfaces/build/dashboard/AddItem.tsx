import { t } from '@toastable/shared';
import { Button } from '../../../parts/Button.tsx';
import { Icon } from '../../../parts/Icon.tsx';
import type { IconName } from '../../../parts/Icon.tsx';
import { ITEMS_MOST } from './arrange.ts';
import type { Dragging, Kind } from './useDragging.ts';
import styles from './AddItem.module.css';

/** What can be put on a dashboard. Everything that adds something goes through this list. */
export const KINDS: readonly (readonly [Kind, string, IconName])[] = [['number', t('Number'), 'number'], ['chart', t('Chart'), 'chart'], ['list', t('List'), 'rows'], ['text', t('Text'), 'text'],
  ['button', t('Button'), 'button']];

/** Above the page: each is dragged to its place, or clicked, and then it stands behind the others. */
export function AddItem({ dragging: { isFull, canAdd, asks, onAdd, onNew } }: { dragging: Dragging }) {
  return (
    <div role="group" aria-label={t('Add to the dashboard')} className={styles['add']}>
      <span>{t('Add')}</span>
      {KINDS.map(([kind, label, icon]) => (
        <Button key={kind} icon={icon} disabled={!canAdd(kind)} aria-haspopup={asks(kind) ? 'menu' : undefined} title={t('Drag it onto the page, or click it.')} onPointerDown={onNew(kind)}
          onClick={({ currentTarget }) => { onAdd(kind, currentTarget); }}>{label}</Button>
      ))}
      {isFull && <span>{t('A dashboard has room for {most} things.', { most: ITEMS_MOST })}</span>}
    </div>
  );
}
/** In place of a dashboard with nothing on it. While something is dragged only the canvas is left of it, and that stays, because a finger may still be on one of the tiles. */
export function BlankPage({ dragging: { held, canAdd, asks, onAdd, onNew } }: { dragging: Dragging }) {
  return (
    <section aria-labelledby="blank-page" className={styles['blank']} data-dragging={held !== null || undefined}>
      <h2 id="blank-page">{t('Drag something here, or click it above')}</h2>
      <div className={styles['tiles']}>
        {KINDS.map(([kind, label, icon]) => (
          <button key={kind} type="button" disabled={!canAdd(kind)} aria-haspopup={asks(kind) ? 'menu' : undefined} onPointerDown={onNew(kind)} onClick={({ currentTarget }) => { onAdd(kind, currentTarget); }}>
            <Icon name={icon} /><span>{label}</span></button>
        ))}
      </div>
    </section>
  );
}
