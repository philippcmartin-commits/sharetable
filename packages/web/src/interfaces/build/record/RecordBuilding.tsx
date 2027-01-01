import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { t } from '@toastable/shared';
import { ArrangingContext } from '../../../record/arranging.ts';
import type { RecordArranging } from '../../../record/arranging.ts';
import { ArrangedFields } from './ArrangedFields.tsx';
import { ChoosingContext, forgetWanted, KEYS_ID } from './chosen.ts';
import type { ChosenField } from './chosen.ts';

/** Around everything in the builder: the fields of an open record can be moved and chosen, and the settings know which one is. */
export function RecordBuilding({ children }: { children: ReactNode }) {
  const [chosen, choose] = useState<ChosenField | null>(null);
  const [said, setSaid] = useState('');
  const opener = useRef(null);
  const choosing = useMemo(() => ({ chosen, choose, opener, say: (text: string) => { setSaid((before) => (before === text ? `${text}\u00a0` : text)); } }), [chosen]);
  // The next record keeps the chosen field: that is how somebody tries out a condition.
  const arranging = useMemo((): RecordArranging => ({ Fields: ArrangedFields, opened: () => () => { choose(null); } }), []);
  useEffect(forgetWanted, []);
  return (
    <ChoosingContext value={choosing}><ArrangingContext value={arranging}>
      {children}
      <p role="status" className="unseen">{said}</p>
      <p id={KEYS_ID} className="unseen">{t('Arrow keys move it, also beside other fields and away from them. Enter shows its settings, Delete takes it off the page.')}</p>
    </ArrangingContext></ChoosingContext>
  );
}
