import { memo } from 'react';
import { t } from '@toastable/shared';
import { RecordButton } from '../../clicks/RecordButton.tsx';
import { CellView } from '../../fields/CellView.tsx';
import { names } from '../../look/names.ts';
import { IconButton } from '../../parts/Button.tsx';
import { Icon } from '../../parts/Icon.tsx';
import { recordColor } from '../../table/recordColor.ts';
import type { Known } from '../../table/TableData.ts';
import type { ListConfig } from '../../table/viewConfig.ts';
import { coverOf, filled } from './cardFields.ts';
import type { CardField } from './cardFields.ts';
import styles from './Card.module.css';

/** What all cards of a view have in common. The same object as long as the settings are the same. */
export interface CardLook {
  fields: readonly CardField[]; nameOf: (fields: Record<string, unknown>) => string; color: ListConfig['color'];
  /** null: no covers. */ coverFieldId: string | null; /** A place for the cover also where there is none, and the whole picture instead of a cut one. */ cover?: { always: boolean; whole: boolean };
  /** Keys that do something with a card, for screen readers. */ keys: string;
}
interface Props {
  /** undefined: still loading. null: gone. */ record: Known | null | undefined; look: CardLook;
  /** The one that Tab goes to. */ isStop?: boolean; isPending?: boolean; /** On its way to another place. */ isFaded?: boolean;
}
/** One record as a card. Clicks are heard by the board: `data-open` opens it, `data-menu` shows what can be done with it. */
export const Card = memo(function Card({ record, look, isStop = false, isPending = false, isFaded = false }: Props) {
  if (record === undefined) return <div className={names(styles['card'], styles['blank'])}><span /><span /></div>;
  if (record === null) return <div className={names(styles['card'], styles['gone'])}>{t('This record was deleted or is out of sight now.')}</div>;
  const cover = coverOf(look.coverFieldId, record.fields);
  const shown = new Set(filled(look.fields, record.fields));
  // A button has no value, and is there all the same, if its condition fits.
  const fields = look.fields.filter((one) => (one.look.as === 'button' ? !record.hides?.includes(one.field.id) : shown.has(one)));
  const name = look.nameOf(record.fields);
  return (
    <article className={names(styles['card'], isPending && styles['pending'], isFaded && styles['faded'])} data-record={record.id} data-hue={recordColor(look, record)}>
      {(cover || look.cover?.always) && (
        <div className={names(styles['cover'], look.cover?.whole && styles['whole'])}>
          {cover ? <img src={cover.url} alt="" loading="lazy" decoding="async" draggable={false} /> : <Icon name="gallery" size={20} />}
        </div>
      )}
      <h3><button type="button" data-open="" tabIndex={isStop ? 0 : -1} aria-keyshortcuts={look.keys}>{name}</button></h3>
      {fields.length > 0 && (
        <dl>
          {fields.map(({ field, look: how }) => (
            <div key={field.id}><dt title={field.name}>{field.name}</dt><dd>
              {how.as === 'button' ? <RecordButton field={field} record={record} look={how} tabIndex={isStop ? 0 : -1} /> : <CellView
                value={record.fields[field.id] as never} look={how} size="line" />}</dd></div>
          ))}
        </dl>
      )}
      <span className={styles['more']}><IconButton icon="dots" label={t('More about {name}', { name })} data-menu="" tabIndex={isStop ? 0 : -1} aria-haspopup="menu" /></span>
    </article>
  );
});
/** The record that a click or key is about, and what is wanted. null: beside the cards, or on a button that does something of its own. */
export function cardAt(target: EventTarget): { id: string; element: HTMLElement; wants: 'open' | 'menu' | null } | null {
  const element = (target as Element).closest<HTMLElement>('[data-record]');
  const id = element?.dataset['record'];
  if (!element || !id || (target as Element).closest('[data-press]')) return null;
  return { id, element, wants: (target as Element).closest('[data-menu]') ? 'menu' : (target as Element).closest('[data-open]') ? 'open' : null };
}
