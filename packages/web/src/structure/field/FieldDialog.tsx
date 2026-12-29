import { useState } from 'react';
import { isTime, t, zoneOf } from '@toastable/shared';
import type { FieldDescription, FieldUpdate, Id } from '@toastable/shared';
import { DependenciesDialog } from '../../dependencies/DependenciesDialog.tsx';
import { FormError } from '../../parts/FormError.tsx';
import { call } from '../../api/call.ts';
import { fieldIn } from '../../fields/look.ts';
import { FilterFormContext, useFilterForm } from '../../filter/filterForm.ts';
import { Button } from '../../parts/Button.tsx';
import { Dialog } from '../../parts/Dialog.tsx';
import { Labelled, TextField } from '../../parts/TextField.tsx';
import { useSubmit } from '../../parts/useSubmit.ts';
import { currentBase, loadBase } from '../../state/places.ts';
import { FixedType } from '../../syncs/FixedType.tsx';
import { takesOptions, whyKept } from '../../syncs/signs.ts';
import { DefaultValue } from '../settings/DefaultValue.tsx';
import { FieldSettings } from '../settings/FieldSettings.tsx';
import styles from '../Structure.module.css';
import { draftOf, problemIn, requestOf, withLines, withType } from './fieldDraft.ts';
import type { Around, DraftProblem, FieldDraft } from './fieldDraft.ts';
import { LossReview, Notices } from './LossReview.tsx';
import { NewerNotice } from './NewerNotice.tsx';
import type { Newer } from './NewerNotice.tsx';
import { onNewer, saveField } from './saveField.ts';
import { offeredTypes } from './typeGroups.ts';
import { TypePicker } from './TypePicker.tsx';

/** `review`: the dry run found something to lose. `saved`: it is done, and the server has something to say about it. */
type Step = { at: 'edit' } | { at: 'review'; answer: FieldUpdate } | { at: 'saved'; warnings: string[] };
/** A new field, or name, type and settings of one. `onSaved` runs when the base is loaded again. */
export function FieldDialog({ base, table, field: asked, onSaved, onClose }: Around & { field: FieldDescription | null; onSaved?: ((id: Id<'field'>) => void) | undefined; onClose: () => void }) {
  /** The field as it was when this person began. What differs from it is what they changed. */
  const [field, setField] = useState(asked);
  const [draft, setDraft] = useState<FieldDraft>(field ? draftOf(field) : { name: '', description: '', default: null, type: 'text', options: {} });
  const [step, setStep] = useState<Step>({ at: 'edit' });
  const [problem, setProblem] = useState<DraftProblem | null>(null);
  /** The text of "several at once" while it isn't in the list yet. */
  const [many, setMany] = useState<string | null>(null);
  const [newer, setNewer] = useState<Newer | null>(null);
  /** The settings keep some of what is written to themselves, so another draft needs new ones. */
  const [round, setRound] = useState(0);
  const [asksMore, setAsksMore] = useState(false);
  const { form, isComplete } = useFilterForm();
  const place = { baseId: base.id, tableId: table.id };
  const change = (next: FieldDraft): void => { setDraft(next); setProblem(null); };

  const finish = async (id: Id<'field'>, warnings: string[]): Promise<void> => {
    await loadBase();
    onSaved?.(id);
    if (warnings.length > 0) setStep({ at: 'saved', warnings }); else onClose();
  };
  const { busy, submit, error, path, errorAt } = useSubmit(async () => {
    if (step.at === 'saved') { onClose(); return; }
    // Kept, so that a second try sends the same options and not new ones with the same names.
    const whole = withLines(draft, many);
    if (whole !== draft) { setDraft(whole); setMany(null); }
    const found = problemIn(whole);
    setProblem(found);
    // In the review the editors aren't on the screen, and what they had was complete.
    if (found || !isComplete()) return;
    if (!field) { const { id, warnings } = await call('createField', { params: place, body: requestOf(whole) }); await finish(id, warnings); return; }
    const outcome = await saveField(place, whole, field, step.at === 'review' ? step.answer : null);
    if (outcome.at === 'review') { setStep(outcome); return; }
    if (outcome.at === 'newer') { setStep({ at: 'edit' }); setNewer({ shows: 'own', other: null }); return; }
    await finish(field.id, outcome.warnings);
  });
  const show = (next: FieldDraft): void => { setProblem(null); setMany(null); setDraft(next); setRound((before) => before + 1); };
  /** Between what this person entered and the newest state. */
  const switching = useSubmit(async () => {
    if (!field || !newer) return;
    const own = withLines(draft, many);
    if (newer.other) { setNewer({ shows: newer.shows === 'own' ? 'newest' : 'own', other: own }); show(newer.other); return; }
    await loadBase();
    const now = currentBase();
    const newest = now && fieldIn(now, field.id);
    if (!newest) throw new Error(t('This field is not there any more. Somebody else deleted it.'));
    setNewer({ shows: 'newest', other: onNewer(own, field, newest) });
    setField(newest);
    show(draftOf(newest));
  });

  const nameError = problem?.at === 'name' ? problem.message : errorAt('name');
  const formulaError = errorAt('formula');
  const defaultError = errorAt('default');
  const wrong = formulaError === null ? null : { message: formulaError, at: path.at(-2) === 'formula' ? Number(path.at(-1)) : null };
  if (step.at === 'saved') {
    return <Dialog title={field ? t('The field is changed') : t('The field is there')} onClose={onClose} onSubmit={submit}
      actions={<Button look="main" type="submit" autoFocus>{t('Understood')}</Button>}><Notices warnings={step.warnings} /></Dialog>;
  }
  if (step.at === 'review' && field) {
    return (
      <Dialog key="review" title={t('Look at this before you save')} size="l" onClose={onClose} onSubmit={submit}
        actions={<><Button autoFocus onClick={() => { setStep({ at: 'edit' }); }}>{t('Back')}</Button><Button look={step.answer.loses ? 'danger' : 'main'} type="submit"
          busy={busy}>{step.answer.loses ? t('Save anyway') : t('Save')}</Button></>}>
        <LossReview base={base} table={table} field={field} answer={step.answer} />
        <FormError>{error ?? nameError ?? formulaError ?? defaultError}</FormError>
      </Dialog>
    );
  }
  return (<>
    <Dialog key="edit" title={field ? t('Change "{name}"', { name: field.name }) : t('New field')} size="l" onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy}>{field ? t('Save') : t('Create field')}</Button></>}>
      {newer && <NewerNotice newer={newer} busy={switching.busy} onSwitch={switching.submit} />}
      <TextField label={t('Name')} value={draft.name} required autoFocus maxLength={255} autoComplete="off" error={nameError} onChange={(name) => { change({ ...draft, name }); }} />
      {field && whyKept(table, field.id) ? <FixedType type={draft.type} zone={isTime(field) ? zoneOf(field, base) : null} takesOptions={takesOptions(table, field.id)} />
        : <TypePicker type={draft.type} offered={offeredTypes(field, table)} onChange={(type) => { change(withType(draft, type, field, { base, table })); }} />}
      <FilterFormContext value={form}>
        {(!field || !whyKept(table, field.id) || takesOptions(table, field.id)) && <FieldSettings key={`${draft.type} ${round}`} base={base} table={table} saved={field} draft={draft} wrong={wrong} many={many} onMany={setMany}
          onChange={(options) => { change({ ...draft, options } as FieldDraft); }} />}
        <DefaultValue key={`default ${draft.type} ${round}` /* no text */} base={base} saved={field} draft={draft} error={defaultError} onChange={(next) => { change({ ...draft, default: next }); }} />
      </FilterFormContext>
      <Labelled label={t('Description')} hint={t('Shown to everyone when the pointer rests on the name.')}>
        {(ids) => <textarea {...ids} className={styles['text']} rows={2} maxLength={5000} value={draft.description} onChange={({ target }) => { change({ ...draft, description: target.value }); }} />}
      </Labelled>
      {field && <div><Button icon="branch" onClick={() => { setAsksMore(true); }}>{t('Show dependencies')}</Button></div>}
      <FormError>{problem?.at === 'options' ? problem.message : error ?? switching.error}</FormError>
    </Dialog>
    {field && asksMore && <DependenciesDialog baseId={base.id} field={field} onClose={() => { setAsksMore(false); }} />}
  </>);
}
