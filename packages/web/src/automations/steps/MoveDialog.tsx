import { useState } from 'react';
import { t } from '@sharetable/shared';
import { Button } from '../../parts/Button.tsx';
import { Dialog } from '../../parts/Dialog.tsx';
import { moveStep, placesFor } from '../draft/places.ts';
import type { StepId } from '../draft/tree.ts';
import { useEditing, useScope } from '../editing.ts';
import { placeName } from './placeNames.ts';
import styles from './Flow.module.css';

/** Every place where this step can go, by name. */
export function MoveDialog({ stepId, onClose }: { stepId: StepId; onClose: () => void }) {
  const { draft, open } = useEditing();
  const { numbers } = useScope(null);
  const { places, now } = placesFor(draft, stepId);
  const [chosen, setChosen] = useState(now);
  const go = (): void => { const place = places[chosen]; if (place && chosen !== now) open.change((before) => moveStep(before, stepId, place), t('moving a step')); onClose(); };
  return (
    <Dialog title={t('Move the step')} onClose={onClose} onSubmit={go} actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" disabled={chosen === now}>{t('Move')}</Button></>}>
      <fieldset className={styles['places']}>
        <legend>{t('Where to')}</legend>
        {places.map((place, index) => (
          <label key={index}><input type="radio" name="place" checked={index === chosen}
            onChange={() => { setChosen(index); }} /><span>{index === now ? t('Where it is now') : placeName(draft, place, numbers)}</span></label>
        ))}
      </fieldset>
      <p className={styles['hint']}>{t('Places where a step can\'t stand are left out: nothing comes after a group, and a repeating group doesn\'t go into another one.')}</p>
    </Dialog>
  );
}
