import { useMemo } from 'react';
import type { Ref } from 'react';
import { locale, t, tCount } from '@sharetable/shared';
import { names } from '../../look/names.ts';
import { IconButton } from '../../parts/Button.tsx';
import type { TableData } from '../../table/TableData.ts';
import { CardList } from '../cards/CardList.tsx';
import type { CardListHandle, Cards } from '../cards/CardList.tsx';
import type { CardLook } from '../cards/Card.tsx';
import type { Stack as StackPart } from './stacks.ts';
import styles from './Kanban.module.css';

const NUMBERS = new Intl.NumberFormat(locale());
interface Props {
  stack: StackPart; data: TableData; opened: number; look: CardLook; left: number; ref: Ref<CardListHandle>;
  active: string | null; onActive: (id: string) => void; pending: ReadonlySet<string>; leaving: string | null;
  /** A card is held over it. */ isTarget: boolean; /** Records that are just coming or going. */ change: number;
  onAdd: (() => void) | null; onSeen: (from: number, to: number) => void; top: number; onScroll: (top: number) => void;
}
/** One stack with its name, its number of records and its cards. */
export function Stack({ stack: { key, name, hue, start, count }, data, opened, look, left, ref, active, onActive, pending, leaving, isTarget, change, onAdd, onSeen, top, onScroll }: Props) {
  const cards = useMemo((): Cards => ({
    order: opened, count, at: (index) => data.at(start + index),
    indexOf: (id) => { const place = data.placeOf(id); return place === null || place < start || place >= start + count ? null : place - start; },
  }), [data, opened, start, count]);
  return (
    <section className={names(styles['stack'], isTarget && styles['target'])} style={{ left }} data-stack={key} aria-label={tCount(count + change, '{name}, {count} record', '{name}, {count} records', { name })}>
      <header>
        <h2 className={hue ? styles['option'] : styles['name']} data-hue={hue}>{name}</h2><span className={styles['count']} aria-hidden="true">{NUMBERS.format(count + change)}</span>
        {onAdd && <IconButton icon="plus" label={t('New record in {name}', { name })} onClick={onAdd} />}
      </header>
      <CardList ref={ref} label={t('Records in {name}', { name })} cards={cards} look={look} active={active} onActive={onActive}
        pending={pending} leaving={leaving} onSeen={onSeen} top={top} onScroll={onScroll} />
    </section>
  );
}
