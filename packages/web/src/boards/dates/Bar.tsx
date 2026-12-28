import { memo } from 'react';
import { names } from '../../look/names.ts';
import { Icon } from '../../parts/Icon.tsx';
import type { BarText } from './barLook.ts';
import { DATE_KEYS } from './dateKeys.ts';
import type { Can, DatedItem } from './useDates.ts';
import styles from './Bar.module.css';

interface Props {
  item: DatedItem; textOf: (item: DatedItem) => BarText; can: Can; left: string; width: string; top: number;
  /** It goes on before or after what is shown here. */ isFromBefore?: boolean; isGoingOn?: boolean;
  /** How far the words are moved to the right to stay in sight, in pixels. */ shift?: number; isStop?: boolean; isPending?: boolean; /** Under the pointer right now. */ isHeld?: boolean;
}
/** One record from its first to its last day. Clicks and drags are heard by the board, as with cards. */
export const Bar = memo(function Bar({ item, textOf, can, left, width, top, isFromBefore = false, isGoingOn = false, shift = 0, isStop = false, isPending = false, isHeld = false }: Props) {
  const { name, time, more, hue, whole } = textOf(item);
  const { state } = item.span;
  return (
    <div data-record={item.id} data-hue={hue} style={{ left, width, top }} title={whole}
      className={names(styles['bar'], can.move && styles['movable'], isFromBefore && styles['before'], isGoingOn && styles['after'], isPending && styles['pending'], isHeld && styles['held'])}>
      {can.start && state === 'whole' && !isFromBefore && <span data-edge="start" className={styles['edge']} />}
      <button type="button" data-open="" tabIndex={isStop ? 0 : -1} aria-label={whole} aria-keyshortcuts={can.move ? DATE_KEYS : undefined}>
        <span className={styles['words']} style={shift > 0 ? { translate: `${shift}px` } : undefined}>
          {state === 'reversed' && <Icon name="warn" size={12} />}{time && !isFromBefore && <time>{time}</time>}<b>{name}</b>{more && <span>{more}</span>}
        </span>
      </button>
      {can.end && !isGoingOn && <span data-edge="end" className={names(styles['edge'], styles['last'])} />}
    </div>
  );
});
