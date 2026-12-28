import { useState } from 'react';
import type { ReactNode } from 'react';
import { t } from '@sharetable/shared';
import type { AutomationSummary, Id } from '@sharetable/shared';
import { Button } from '../../parts/Button.tsx';
import { Dialog } from '../../parts/Dialog.tsx';
import { FormError } from '../../parts/FormError.tsx';
import type { MenuItem } from '../../parts/Menu.tsx';
import { Labelled, TextField } from '../../parts/TextField.tsx';
import { say, tell } from '../../parts/Toasts.tsx';
import { useSubmit } from '../../parts/useSubmit.ts';
import { basePlace, goTo } from '../../state/place.ts';
import { copyName } from '../../structure/freeName.ts';
import { NEEDS_RIGHT } from '../draft/guarded.ts';
import type { Guarded } from '../draft/guarded.ts';
import { COPIED_WITHOUT_SECRETS } from '../draft/scripts.ts';
import { describe, duplicate, move, remove } from './automationActions.ts';
import styles from './List.module.css';

/** Everything that can be done with an automation as a whole, for the list and the editor. `dialog` has to be drawn somewhere. */
export function useAutomationMenu({ baseId, closed, all, onChanged, onOpen }: { baseId: Id<'base'>; closed: readonly Guarded[]; all: readonly AutomationSummary[]; onChanged: () => void;
  /** null: the open one is gone. */ onOpen: (id: Id<'automation'> | null) => void }): {
  itemsFor: (one: AutomationSummary) => MenuItem[]; dialog: ReactNode;
} {
  const [editing, setEditing] = useState<AutomationSummary | null>(null);
  const done = (work: Promise<unknown>): void => { tell(work.then(onChanged)); };
  const itemsFor = (one: AutomationSummary): MenuItem[] => {
    const beside = all.filter(({ section }) => section === one.section);
    const at = beside.findIndex(({ id }) => id === one.id);
    const to = (index: number): (() => void) => () => { done(move(baseId, one.id, beside[index]?.id ?? nextAfter(all, beside.at(-1)?.id))); };
    return [
      { label: t('Name, description, section'), icon: 'pencil', onSelect: () => { setEditing(one); } },
      { label: t('Runs'), icon: 'history', onSelect: () => { goTo(basePlace(baseId, { part: 'automations', automationId: one.id, runs: 'all' })); } },
      { label: t('Duplicate'), icon: 'copy', why: closed.filter((kind) => one.steps.includes(kind)).map((kind) => NEEDS_RIGHT[kind])[0], onSelect: () => {
        tell(duplicate(baseId, one.id, copyName(one.name, all.map(({ name }) => name))).then(({ id, isWhole }) => { onChanged(); onOpen(id); if (!isWhole) say(COPIED_WITHOUT_SECRETS); })); } },
      { label: t('Move up'), icon: 'arrowUp', line: true, onSelect: to(at - 1), why: at <= 0 ? t('It is the first one here.') : undefined },
      { label: t('Move down'), icon: 'arrowDown', onSelect: to(at + 2), why: at === beside.length - 1 ? t('It is the last one here.') : undefined },
      { label: t('Delete'), icon: 'trash', danger: true, line: true, onSelect: () => { done(remove(baseId, one, onChanged).then(() => { onOpen(null); })); } },
    ];
  };
  return { itemsFor, dialog: editing && <AboutDialog one={editing} sections={[...new Set(all.map(({ section }) => section))].filter(Boolean)} onClose={() => { setEditing(null); }}
    onSave={async (next) => { await describe(baseId, editing.id, next); onChanged(); }} /> };
}
/** The one behind the last of a section. null: the end of the whole list. */
const nextAfter = (all: readonly AutomationSummary[], id: string | undefined): Id<'automation'> | null => all[all.findIndex((one) => one.id === id) + 1]?.id ?? null;
type About = Pick<AutomationSummary, 'name' | 'description' | 'section'>;
export const changedIn = (before: About, next: About): Partial<About> => Object.fromEntries((['name', 'description', 'section'] as const).filter((key) => next[key] !== before[key]).map((key) => [key, next[key]]));
function AboutDialog({ one, sections, onSave, onClose }: { one: AutomationSummary; sections: readonly string[]; /** Only what is different: somebody else may have changed the rest meanwhile. */
  onSave: (next: Partial<About>) => Promise<unknown>; onClose: () => void }) {
  const [name, setName] = useState(one.name);
  const [description, setDescription] = useState(one.description);
  const [section, setSection] = useState(one.section);
  const { busy, submit, error } = useSubmit(async () => { await onSave(changedIn(one, { name: name.trim(), description, section: section.trim() })); onClose(); });
  return (
    <Dialog title={t('About this automation')} onClose={onClose} onSubmit={submit} actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy}
      disabled={!name.trim()}>{t('Save')}</Button></>}>
      <TextField label={t('Name')} value={name} maxLength={255} autoComplete="off" onChange={setName} />
      <Labelled label={t('Description')}>{(ids) => <textarea {...ids} className={styles['area']} rows={3} maxLength={5000} value={description}
        onChange={({ target }) => { setDescription(target.value); }} />}</Labelled>
      <TextField label={t('Section')} value={section} maxLength={255} autoComplete="off" list="automation-sections"
        hint={t('Automations with the same section stand together. A new name makes a new one.')} onChange={setSection} />
      <datalist id="automation-sections">{sections.map((one) => <option key={one} value={one} />)}</datalist>
      <FormError>{error}</FormError>
    </Dialog>
  );
}
