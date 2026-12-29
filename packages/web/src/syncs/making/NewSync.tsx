import { useEffect, useRef, useState } from 'react';
import { t } from '@toastable/shared';
import type { BaseDescription, CreatedSync } from '@toastable/shared';
import { call } from '../../api/call.ts';
import { FilterFormContext, useFilterForm } from '../../filter/filterForm.ts';
import { Button } from '../../parts/Button.tsx';
import { Dialog } from '../../parts/Dialog.tsx';
import { FormError } from '../../parts/FormError.tsx';
import { useSubmit } from '../../parts/useSubmit.ts';
import { loadBase } from '../../state/places.ts';
import type { Source } from '../otherBase.ts';
import { alongWishes, linkedTables, problemAlong, together, wantedOf } from './along.ts';
import type { Along, Wanted } from './along.ts';
import { problemAt, wishFrom } from './draft.ts';
import type { SyncDraft } from './draft.ts';
import { FieldsChoice } from './FieldsChoice.tsx';
import { LinkedTables } from './LinkedTables.tsx';
import { Made } from './Made.tsx';
import { RecordsChoice } from './RecordsChoice.tsx';
import { SourceStep } from './SourceStep.tsx';
import type { ChosenSource } from './SourceStep.tsx';
import { Summary } from './Summary.tsx';
import { WaysChoice } from './WaysChoice.tsx';
import styles from './Making.module.css';

const ALL_STEPS = ['source', 'fields', 'linked', 'records', 'ways', 'summary'] as const;
type Step = (typeof ALL_STEPS)[number];
function titleOf(step: Step, at: number, of: number): string {
  switch (step) {
    case 'source': return t('Step {at} of {of}: Which table', { at, of });
    case 'fields': return t('Step {at} of {of}: Fields', { at, of });
    case 'linked': return t('Step {at} of {of}: Linked tables', { at, of });
    case 'records': return t('Step {at} of {of}: Records', { at, of });
    case 'ways': return t('Step {at} of {of}: Which way', { at, of });
    case 'summary': return t('Step {at} of {of}: Look at it once more', { at, of });
  }
}

/** Makes a table that is kept up to date from another base, one question after the other. */
export default function NewSync({ base, onClose }: { base: BaseDescription; onClose: () => void }) {
  const [at, setAt] = useState(0);
  const [chosen, setChosen] = useState<ChosenSource>({ baseId: null, tableId: null });
  const [wanted, setWanted] = useState<Wanted | null>(null);
  const [along, setAlong] = useState<Along>(new Map());
  const [problemThere, setProblemThere] = useState<ReturnType<typeof problemAlong>>(null);
  /** null: as in the source. */ const [name, setName] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [made, setMade] = useState<CreatedSync | null>(null);
  const { form, isComplete } = useFilterForm();
  const heading = useRef<HTMLHeadingElement>(null);
  const linked = wanted ? linkedTables(wanted) : [];
  // Only asked if there is something to choose. It comes after the fields, so the steps before it keep their place.
  const steps = ALL_STEPS.filter((one) => one !== 'linked' || linked.length > 0);
  const step = steps[at] ?? 'source';
  const [main, ...others] = wanted ? together(wanted, along) : [];
  const called = name ?? wanted?.source.table.name ?? '';
  const isFirst = useRef(true);
  // So that a screen reader says where one is now. The first step begins with its first choice.
  useEffect(() => { if (isFirst.current) isFirst.current = false; else heading.current?.focus(); }, [at]);
  const go = (to: number): void => { setProblem(null); setProblemThere(null); setAt(to); };
  const take = (source: Source | null): void => {
    setWanted((now) => {
      if (!source) return null;
      // Going back a step loads the same table once more, and nothing of what was chosen is lost.
      if (now?.source.table.id === source.table.id) return now;
      return wantedOf(source);
    });
  };
  const { busy, submit, error, errorAt } = useSubmit(async () => {
    if (!wanted || !main) return;
    const { source, fields, draft } = main;
    if (step === 'linked') {
      const there = problemAlong(wanted, along);
      setProblemThere(there);
      if (there || !isComplete()) return;
    }
    if (step === 'fields' || step === 'records' || step === 'ways') {
      if (!isComplete()) return;
      const found = problemAt(step, draft, fields, source.table.primaryFieldId);
      setProblem(found);
      if (found) return;
    }
    if (step !== 'summary') { go(at + 1); return; }
    const sync = await call('createSync', { params: { baseId: base.id }, body: { sourceTableId: source.table.id, ...(name === null ? {} : { name: name.trim() }), ...wishFrom(draft, fields), along: alongWishes(others) } });
    setMade(sync);
    await loadBase();
  });
  const nameError = errorAt('name');
  if (made) return <Made base={base} made={made} onClose={onClose} />;
  const change = (draft: SyncDraft): void => { setProblem(null); setWanted((now) => now && { ...now, draft }); };
  return (
    <Dialog title={t('Sync from another base')} size="l" onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button>{at > 0 && <Button onClick={() => { go(at - 1); }}>{t('Back')}</Button>}
        <Button look="main" type="submit" busy={busy} disabled={!wanted || !called.trim()}>{step === 'summary' ? t('Make the sync') : t('Next')}</Button></>}>
      <h3 ref={heading} tabIndex={-1} className={styles['step']}>{titleOf(step, at + 1, steps.length)}</h3>
      {step === 'source' && <SourceStep into={base} chosen={chosen} onChoose={(next) => { setChosen(next); setName(null); setWanted(null); setAlong(new Map()); }} onSource={take} name={called} nameError={nameError} onName={setName} />}
      {wanted && step === 'fields' && <FieldsChoice table={wanted.source.table} fields={wanted.fields} zones={wanted.source.offer.zones} draft={wanted.draft} onChange={change} />}
      {wanted && step === 'linked' && <FilterFormContext value={form}>
        <LinkedTables into={base} main={wanted} linked={linked} along={along} problem={problemThere} onChange={(next) => { setProblemThere(null); setAlong(next); }} />
      </FilterFormContext>}
      {wanted && step === 'records' && <FilterFormContext value={form}><RecordsChoice base={wanted.source.base} table={wanted.source.table} fields={wanted.fields} draft={wanted.draft} onChange={change} /></FilterFormContext>}
      {main && step === 'ways' && <WaysChoice fields={main.fields} missingFor={main.source.offer.missingFor} draft={main.draft} onChange={change} />}
      {main && step === 'summary' && <Summary into={base} tables={[{ ...main, name: called }, ...others.map((one) => ({ ...one, name: one.source.table.name }))]} />}
      <FormError>{problem ?? error ?? (step === 'summary' ? nameError : null)}</FormError>
    </Dialog>
  );
}
