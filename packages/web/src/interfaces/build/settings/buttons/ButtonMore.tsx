import { useState } from 'react';
import { t } from '@toastable/shared';
import type { PageButton, TableDescription } from '@toastable/shared';
import { ShowIfButton, withShowIf } from '../../../../filter/ShowIf.tsx';
import { HUES } from '../../../../look/hues.ts';
import { ChoiceList } from '../../../../parts/ChoiceList.tsx';
import { TextField } from '../../../../parts/TextField.tsx';
import { Check, Setting } from '../../../../structure/settings/Setting.tsx';
import { useBuilding } from '../../building.ts';
import { Conditions } from '../Conditions.tsx';
import styles from '../Settings.module.css';

const NO_WORDS = { title: '', text: '', yes: '' };
/** Whatever a button does: its colour, whether it asks first, and for which records it is there. */
export function ButtonMore({ button, table, onChange }: { button: PageButton; table: TableDescription; onChange: (button: PageButton, topic?: string) => void }) {
  const { base } = useBuilding();
  const [isOpen, setOpen] = useState(false);
  const { asks, ...withoutQuestion } = button;
  const { color, showIf } = button;
  const isAsking = asks !== undefined || button.removes === true;
  const say = (words: Partial<typeof NO_WORDS>, topic: string): void => { onChange({ ...button, asks: { ...NO_WORDS, ...asks, ...words } }, `${topic} ${button.id}` /* no text */); };
  return (
    <>
      <Setting label={t('Colour')} plain>
        <ChoiceList label={t('Colour')} many={false} chosen={[color ?? (button.removes ? 'red' : 'green')]} choices={HUES.map(([id, name]) => ({ id, name, hue: id }))}
          onChange={([next]) => { if (next) onChange({ ...button, color: next }); }} />
      </Setting>
      <Check checked={isAsking} disabled={button.removes === true} onChange={(checked) => { onChange(checked ? { ...button, asks: NO_WORDS } : withoutQuestion); }}>{button.removes ? t('Asks first, always') : t('Asks first')}</Check>
      {isAsking && <>
        <TextField label={t('Question')} value={asks?.title ?? ''} placeholder={t('Are you sure?')} maxLength={120} autoComplete="off" onChange={(title) => { say({ title }, 'question'); }} />
        <TextField label={t('What stands below it')} value={asks?.text ?? ''} maxLength={1000} autoComplete="off" onChange={(text) => { say({ text }, 'below'); }} />
        <TextField label={t('Text of the yes')} value={asks?.yes ?? ''} placeholder={button.removes ? t('Delete') : t('Yes, go on')} maxLength={60} autoComplete="off" onChange={(yes) => { say({ yes }, 'yes'); }} />
      </>}
      <div className={styles['row']}><span className={styles['name']}>{showIf ? t('Only there for some records') : t('There for every record')}</span>
        <ShowIfButton name={button.label} showIf={showIf} isOpen={isOpen} onToggle={() => { setOpen(!isOpen); }} /></div>
      {isOpen && <section aria-label={t('Show {name} only if', { name: button.label })}>
        <Conditions base={base} table={table} mayUseMe={false} filter={showIf ?? null} none={t('It is there for every record.')} onChange={(filter) => { onChange(withShowIf(button, filter), `button shown ${button.id}` /* no text */); }} />
      </section>}
    </>
  );
}
