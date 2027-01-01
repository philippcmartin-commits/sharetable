import { useLayoutEffect, useRef } from 'react';
import { hasRecords, t } from '@toastable/shared';
import type { DashboardItem } from '@toastable/shared';
import { Button, IconButton } from '../../../parts/Button.tsx';
import { Select } from '../../../parts/Select.tsx';
import { Setting } from '../../../structure/settings/Setting.tsx';
import { useChange } from '../building.ts';
import { COLUMNS, ITEMS_MOST, widthIn } from '../dashboard/arrange.ts';
import type { Arranging } from '../dashboard/useArranging.ts';
import { Text, Title } from './AboutGroup.tsx';
import { Group } from './Group.tsx';
import styles from './Settings.module.css';

const HEIGHTS = [['low', t('Low|height')], ['medium', t('Medium|height')], ['high', t('High|height')]] as const;
/** Title, text, place and size of one item of a dashboard. The same can be done on the dashboard with mouse and keyboard. */
export function ItemGroup({ item, index, items, arranging }: { item: DashboardItem; index: number; items: readonly DashboardItem[]; arranging: Arranging }) {
  const change = useChange();
  const count = items.length;
  const mine = { items, index };
  const places = useRef<HTMLSpanElement>(null);
  const hasMoved = useRef(false);
  const moveTo = (place: number): void => { hasMoved.current = true; arranging.move(mine, place); };
  // At the first and the last place the button that was pressed can't be pressed any more, and would lose the focus.
  useLayoutEffect(() => {
    if (hasMoved.current && (index === 0 || index === count - 1)) places.current?.querySelector<HTMLElement>('button:enabled')?.focus();
    hasMoved.current = false;
  }, [index]); // eslint-disable-line react-hooks/exhaustive-deps
  const resize = (by: number): void => { change({ width: widthIn(item.width + by) }, t('the change of the size')); };
  const width = t('{width} of {columns} columns', { width: item.width, columns: COLUMNS });
  return (
    <Group id="about" title={item.kind === 'button' ? t('Text and size') : t('Title and size')} brief={width}>
      <Title value={item.title} onChange={(title) => { change({ title }, t('the change of the title'), 'title'); }} />
      {item.kind === 'text' && <Text label={t('Text')} value={item.text} most={20_000} hint={t('You can use **bold**, # headings, - lists and [links](https://…).')} onChange={(text) => { change({ text },
        t('the change of the text'), 'text'); }} />}
      <Setting label={t('Width')} plain>
        <span className={styles['row']}>
          <IconButton icon="minus" label={t('Narrower')} disabled={widthIn(item.width - 1) === item.width} onClick={() => { resize(-1); }} />
          <span role="status">{width}</span>
          <IconButton icon="plus" label={t('Wider')} disabled={item.width >= COLUMNS} onClick={() => { resize(1); }} />
        </span>
      </Setting>
      {hasRecords(item) && <Setting label={t('Height')}><Select label={t('Height')} value={item.height} options={HEIGHTS} onChange={(height) => { change({ height }, t('the change of the size'));
        }} /></Setting>}
      <Setting label={t('Place {place} of {count}', { place: index + 1, count })} plain>
        <span ref={places} className={styles['row']}>
          <Button icon="up" disabled={index === 0} onClick={() => { moveTo(index - 1); }}>{t('Earlier|place')}</Button>
          <Button icon="down" disabled={index === count - 1} onClick={() => { moveTo(index + 1); }}>{t('Later|place')}</Button>
        </span>
      </Setting>
      <div className={styles['row']}>
        <Button icon="copy" disabled={count >= ITEMS_MOST} title={count >= ITEMS_MOST ? t('A dashboard has room for {most} things.', { most: ITEMS_MOST }) : undefined} onClick={() => { arranging.copy(mine); }}>{t('Duplicate')}</Button>
        <Button look="quiet" icon="trash" onClick={() => { arranging.remove(mine); }}>{t('Delete')}</Button>
      </div>
    </Group>
  );
}
