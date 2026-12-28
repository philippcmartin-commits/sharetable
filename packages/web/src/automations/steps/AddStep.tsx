import { useState } from 'react';
import type { DragEvent } from 'react';
import { t } from '@sharetable/shared';
import { names } from '../../look/names.ts';
import { Icon } from '../../parts/Icon.tsx';
import { Menu } from '../../parts/Menu.tsx';
import type { MenuItem } from '../../parts/Menu.tsx';
import { useStore } from '../../state/store.ts';
import { copyStep, newStep } from '../draft/newStep.ts';
import { moveStep, offeredAt, whyNotHere, whyNotMoved } from '../draft/places.ts';
import type { Place } from '../draft/tree.ts';
import { useEditing } from '../editing.ts';
import { likelyAt } from '../values/likely.ts';
import { copied } from './copied.ts';
import { dragging } from './dragging.ts';
import { addLabel } from './placeNames.ts';
import { STEP_WORDS, offeredSteps } from './stepWords.ts';
import { useStepMenu } from './useStepMenu.ts';
import styles from './Flow.module.css';

/** The place between two steps: a plus to add one, and where a dragged one can be dropped. */
export function AddStep({ place, numbers, isLast }: { place: Place; numbers: ReadonlyMap<`stp${string}`, string>; isLast: boolean }) {
  const { base, draft, open } = useEditing();
  const [anchor, setAnchor] = useState<Element | null>(null);
  const [isOver, setOver] = useState(false);
  const dragged = useStore(dragging);
  const kept = useStore(copied);
  const { add, whyClosed, closed } = useStepMenu();
  const takes = dragged !== null && whyNotMoved(draft, dragged, place) === null;
  const label = addLabel(draft, place, numbers);
  const items = (): MenuItem[] => [
    ...(kept ? [{ label: t('Paste "{name}"', { name: kept.description || STEP_WORDS[kept.type].name }), icon: 'copy' as const, onSelect: () => { add(copyStep(kept), place, t('pasting a step')); },
      why: whyClosed(kept) ?? whyNotHere(draft, kept, place) ?? undefined }] : []),
    ...offeredAt(draft, offeredSteps(closed), place).map(({ type, why }, index): MenuItem => ({ label: STEP_WORDS[type].name, icon: STEP_WORDS[type].icon, why: why ?? undefined, line: index === 0
      && kept !== null, onSelect: () => { add(newStep(type, likelyAt(draft, place.level, base)), place, t('adding a step')); } })),
  ];
  const over = (event: DragEvent): void => { if (!takes) return; event.preventDefault(); event.stopPropagation(); setOver(true); };
  return (
    <div className={names(styles['between'], isLast && styles['last'], takes && styles['takes'], takes && isOver && styles['over'])} onDragEnter={over} onDragOver={over} onDragLeave={() => {
      setOver(false); }}
      onDrop={(event) => { setOver(false); if (!takes) return; event.preventDefault(); event.stopPropagation(); open.change((now) => moveStep(now, dragged, place), t('moving a step'));
        dragging.set(null); }}>
      <button type="button" className={styles['add']} aria-label={label} title={label} aria-haspopup="menu" aria-expanded={anchor !== null}
        onClick={(event) => { setAnchor(event.currentTarget); }}><Icon name="plus" size={14} />{isLast && <span aria-hidden="true">{t('Add a step')}</span>}</button>
      {anchor && <Menu anchor={anchor} label={t('Which step')} items={items()} onClose={() => { setAnchor(null); }} />}
    </div>
  );
}
