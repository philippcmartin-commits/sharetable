import { useEffect, useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, FieldDescription } from '@sharetable/shared';
import { IconButton } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { giveFocusBack } from '../parts/focusBack.ts';
import { useMedia } from '../parts/useMedia.ts';
import { currentPlace } from '../state/place.ts';
import { Dependencies } from './Dependencies.tsx';
import styles from './Dependencies.module.css';

interface Props { base: BaseDescription; field: FieldDescription; onClose: () => void }
/** Beside the table. On a phone there is no room beside it, so it lies over everything there, and goes when a line leads away. */
export default function DependenciesPanel(props: Props) {
  return useMedia('(max-width: 699px)') ? <OnPhone {...props} /> : <Beside {...props} />;
}
function Beside({ base, field, onClose }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const back = document.activeElement;
    return () => { giveFocusBack(back); };
  }, []);
  // So that a screen reader says what opened.
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [field.id]);
  return (
    <aside className={styles['panel']} aria-label={t('Dependencies')} onKeyDown={(event) => { if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); onClose(); } }}>
      <header><h2 ref={heading} tabIndex={-1}>{t('Dependencies of "{name}"', { name: field.name })}</h2><IconButton icon="cross" label={t('Close (Escape)')} onClick={onClose} /></header>
      <div className={styles['content']}><Dependencies key={field.id} baseId={base.id} fieldId={field.id} /></div>
    </aside>
  );
}
function OnPhone({ base, field, onClose }: Props) {
  const [first] = useState(currentPlace);
  // The link itself comes first. A new view draws everything here anew, so nothing here could notice it later.
  return (
    <Dialog title={t('Dependencies of "{name}"', { name: field.name })} onClose={onClose}>
      <div onClick={() => { if (currentPlace() !== first) onClose(); }}><Dependencies baseId={base.id} fieldId={field.id} /></div>
    </Dialog>
  );
}
