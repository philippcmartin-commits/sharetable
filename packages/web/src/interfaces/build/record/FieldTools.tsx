import type { KeyboardEvent, PointerEvent } from 'react';
import { t } from '@toastable/shared';
import { IconButton } from '../../../parts/Button.tsx';
import { Icon } from '../../../parts/Icon.tsx';
import styles from './ArrangedFields.module.css';
import { KEYS_ID } from './chosen.ts';

interface Props {
  id: string; name: string; isChosen: boolean; onGrab: (event: PointerEvent<HTMLElement>) => void; onKey: (event: KeyboardEvent<HTMLElement>) => void; onChoose: () => void;
  /** null: conditions decide nothing there. */ onConditions: (() => void) | null; hasConditions: boolean; /** null: nobody can change it. */ onEditable: (() => void) | null; isEditable: boolean; onRemove: () => void;
}
/** On each field the handle that moves it, and on the chosen one what is needed most beside it. The rest is in the settings. */
export function FieldTools({ id, name, isChosen, onGrab, onKey, onChoose, onConditions, hasConditions, onEditable, isEditable, onRemove }: Props) {
  return (
    <div data-tools="" className={styles['tools']} role="group" aria-label={t('Arrange {name}', { name })}>
      <button type="button" data-handle={id} className={styles['handle']} aria-label={t('Move {name}', { name })} aria-describedby={KEYS_ID} title={t('Drag it, or use the arrow keys. A click shows its settings.')}
        onPointerDown={onGrab} onKeyDown={onKey} onClick={onChoose}><Icon name="drag" /></button>
      {isChosen && <>
        {onConditions && <IconButton icon={hasConditions ? 'eyeOff' : 'eye'} label={hasConditions ? t('{name} is only shown under conditions', { name }) : t('Show {name} only under conditions', { name })} onClick={onConditions} />}
        {onEditable && <IconButton icon="pencil" label={t('{name} can be changed', { name })} pressed={isEditable} onClick={onEditable} />}
        <IconButton icon="trash" label={t('Take {name} off the page', { name })} onClick={onRemove} />
      </>}
    </div>
  );
}
