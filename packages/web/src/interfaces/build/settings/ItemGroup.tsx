import { t } from '@sharetable/shared';
import type { DashboardItem } from '@sharetable/shared';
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
export function ItemGroup({ item, index, count, arranging }: { item: DashboardItem; index: number; count: number; arranging: Arranging }) {
  const change = useChange();
  const resize = (by: number): void => { change({ width: widthIn(item.width + by) }, t('the change of the size')); };
  const width = t('{width} of {columns} columns', { width: item.width, columns: COLUMNS });
  return (
    <Group id="about" title={t('Title and size')} brief={width}>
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
      {item.kind !== 'text' && <Setting label={t('Height')}><Select label={t('Height')} value={item.height} options={HEIGHTS} onChange={(height) => { change({ height }, t('the change of the size'));
        }} /></Setting>}
      <Setting label={t('Place {place} of {count}', { place: index + 1, count })} plain>
        <span className={styles['row']}>
          <Button icon="up" disabled={index === 0} onClick={() => { arranging.move(index, index - 1); }}>{t('Earlier|place')}</Button>
          <Button icon="down" disabled={index === count - 1} onClick={() => { arranging.move(index, index + 1); }}>{t('Later|place')}</Button>
        </span>
      </Setting>
      <div className={styles['row']}>
        <Button icon="copy" disabled={count >= ITEMS_MOST} title={count >= ITEMS_MOST ? t('A dashboard has room for {most} things.', { most: ITEMS_MOST }) : undefined} onClick={() => { arranging.copy(index); }}>{t('Duplicate')}</Button>
        <Button look="quiet" icon="trash" onClick={() => { arranging.remove(index); }}>{t('Delete')}</Button>
      </div>
    </Group>
  );
}
