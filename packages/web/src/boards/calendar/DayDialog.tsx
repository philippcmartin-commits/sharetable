import { useMemo, useState } from 'react';
import type { MouseEvent } from 'react';
import { t, tCount } from '@sharetable/shared';
import { Button } from '../../parts/Button.tsx';
import { Dialog } from '../../parts/Dialog.tsx';
import { CardList } from '../cards/CardList.tsx';
import type { Cards } from '../cards/CardList.tsx';
import { cardAt } from '../cards/Card.tsx';
import type { CardLook } from '../cards/Card.tsx';
import type { Day } from '../dates/days.ts';
import { dayName } from '../dates/names.ts';
import type { DatedItem } from '../dates/useDates.ts';
import styles from './Calendar.module.css';

interface Props {
  day: Day; items: readonly DatedItem[]; look: CardLook; pending: ReadonlySet<string>;
  onOpen: (id: string) => void; onMenu: (id: string, anchor: Element) => void; onAdd: (() => void) | null; onClose: () => void;
}
/** Everything on one day as cards. */
export function DayDialog({ day, items, look, pending, onOpen, onMenu, onAdd, onClose }: Props) {
  const [active, setActive] = useState<string | null>(null);
  const cards = useMemo((): Cards => {
    const all = items.filter(({ span }) => span.first <= day && span.last >= day);
    const places = new Map(all.map(({ id }, index) => [id, index]));
    return { order: all, count: all.length, at: (index) => all[index]?.record, indexOf: (id) => places.get(id) ?? null };
  }, [items, day]);
  const onClick = (event: MouseEvent): void => {
    const card = cardAt(event.target);
    if (card?.wants === 'open') { onClose(); onOpen(card.id); }
    if (card?.wants === 'menu') onMenu(card.id, card.element);
  };
  return (
    <Dialog title={dayName(day, 'whole')} onClose={onClose} actions={onAdd && <Button look="main" icon="plus" onClick={() => { onClose(); onAdd(); }}>{t('New record')}</Button>}>
      <p>{cards.count === 0 ? t('No records on this day.') : tCount(cards.count, '{count} record', '{count} records')}</p>
      {cards.count > 0 && (
        <div className={styles['cards']} onClick={onClick}>
          <CardList label={t('Records on {day}', { day: dayName(day, 'whole') })} cards={cards} look={look} active={active} onActive={setActive} pending={pending} />
        </div>
      )}
    </Dialog>
  );
}
