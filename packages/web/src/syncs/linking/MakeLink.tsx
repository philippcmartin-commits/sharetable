import { useState } from 'react';
import type { ReactNode } from 'react';
import { list, t } from '@sharetable/shared';
import type { BaseDescription, FieldDescription, SyncView, TableDescription } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { DependenciesDialog } from '../../dependencies/DependenciesDialog.tsx';
import { FilterFormContext, useFilterForm } from '../../filter/filterForm.ts';
import { Button } from '../../parts/Button.tsx';
import { Dialog } from '../../parts/Dialog.tsx';
import { FormError } from '../../parts/FormError.tsx';
import { Failed, Loading } from '../../parts/Loading.tsx';
import { say } from '../../parts/Toasts.tsx';
import { useLoad } from '../../parts/useLoad.ts';
import { useSubmit } from '../../parts/useSubmit.ts';
import { Go } from '../../shell/Go.tsx';
import { basePlace } from '../../state/place.ts';
import { loadBase } from '../../state/places.ts';
import { Check } from '../../structure/settings/Setting.tsx';
import { Missing } from '../Missing.tsx';
import { readSource } from '../otherBase.ts';
import type { Source } from '../otherBase.ts';
import { alongWishes, linkedTables, problemAlong, together } from '../making/along.ts';
import type { Along, Wanted } from '../making/along.ts';
import { draftOf, offeredFields } from '../making/draft.ts';
import { Bring, WHY_NOT } from '../making/LinkedTables.tsx';
import { Summary } from '../making/Summary.tsx';
import { fieldsWith, otherNames } from './realLink.ts';
import styles from '../making/Making.module.css';

interface Props { base: BaseDescription; table: TableDescription; field: FieldDescription; onClose: () => void }
/** The names in a field of a copy become links, because their table comes along too. The same questions as when a sync is made. */
export function MakeLink({ base, table, field, onClose }: Props) {
  const loaded = useLoad(`make-link-${field.id}`, async () => {
    const { syncs } = await call('listSyncs', { params: { baseId: base.id } });
    const sync = syncs.find(({ id }) => id === table.sync?.id);
    if (!sync?.source) throw new Error(t('The other base isn\'t open to you'));
    return { syncs, sync, from: await readSource(sync.source, base.id) };
  });
  const title = t('Make "{field}" a real link', { field: field.name });
  const only = (what: ReactNode) => <Dialog title={title} size="l" onClose={onClose} actions={<Button onClick={onClose}>{t('Close')}</Button>}><div className={styles['part']}>{what}</div></Dialog>;
  if (loaded.state === 'failed') return only(<Failed error={loaded.error} onRetry={loaded.reload} />);
  if (!loaded.data) return only(<Loading what={t('Looking at the table')} />);
  const { syncs, sync, from } = loaded.data;
  if (!sync.isMine) return only(<><p>{t('Somebody else keeps this sync. A link can only lead to a table that the same person syncs. Take the sync over first, then you can do this.')}</p>
    <p><Go to={basePlace(base.id, { part: 'syncs', tableId: table.id })}>{t('Open the sync')}</Go></p></>);
  if (sync.missing.length > 0) return only(<Missing title={t('To change this sync you need these rights:')} missing={sync.missing} />);
  const main: Wanted = { source: from, fields: offeredFields(from.table, from.offer, sync.fields), draft: draftOf(sync) };
  const own = sync.fields.find(({ fieldId }) => fieldId === field.id);
  const offered = main.fields.find(({ id }) => id === own?.sourceFieldId);
  const linked = linkedTables(main).find(({ tableId }) => tableId === offered?.link?.tableId);
  if (!own?.sourceFieldId || !offered || !linked) return only(<p>{t('The table that this field links to isn\'t open to you, so you can\'t bring it along.')}</p>);
  if (linked.copy === 'on' || linked.copy === 'paused') return only(<p>{WHY_NOT[linked.copy]}</p>);
  return <Form {...{ base, field, title, sync, syncs, main, linked, onClose }} source={from} fieldId={own.sourceFieldId} mayGoBack={offered.link?.mayGoBack === true} />;
}

interface FormProps extends Omit<Props, 'table'> {
  title: string; sync: SyncView; syncs: readonly SyncView[]; source: Source; main: Wanted; linked: ReturnType<typeof linkedTables>[number]; /** In the source. */ fieldId: FieldDescription['id']; mayGoBack: boolean;
}
function Form({ base, field, title, sync, syncs, source, main, linked, fieldId, mayGoBack, onClose }: FormProps) {
  const [along, setAlong] = useState<Along>(new Map([[linked.tableId, null]]));
  const [goesBack, setGoesBack] = useState(false);
  const [isLast, setIsLast] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [showsUses, setShowsUses] = useState(false);
  const { form, isComplete } = useFilterForm();
  const wanted = along.get(linked.tableId) ?? null;
  const [, ...others] = together(main, along);
  const more = otherNames(syncs, sync, source.base, linked.tableId, fieldId);
  const { busy, submit, error } = useSubmit(async () => {
    if (!isLast) {
      const found = problemAlong(main, along);
      setProblem(found && (found.text ?? t('This table can\'t come along yet. Wait until it is loaded.')));
      if (!found && isComplete()) setIsLast(true);
      return;
    }
    await call('changeSync', { params: { baseId: base.id, syncId: sync.id }, body: { fields: fieldsWith(sync, fieldId, goesBack), along: alongWishes(others) } });
    await loadBase();
    onClose();
    say(sync.state === 'paused' ? t('"{table}" comes along. "{field}" becomes a link as soon as the paused sync goes on.', { table: linked.name, field: field.name })
      : t('"{field}" is a link now. The records of "{table}" are coming in.', { field: field.name, table: linked.name }));
  });
  return (
    <Dialog title={title} size="l" onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button>{isLast && <Button onClick={() => { setIsLast(false); }}>{t('Back')}</Button>}
        <Button look="main" type="submit" busy={busy} disabled={!wanted}>{isLast ? t('Make it a link') : t('Next')}</Button></>}>
      {!isLast ? (
        <div className={styles['part']}>
          <p>{t('For that "{table}" comes along as a second table here, with a sync of its own. You choose what of it people can see.', { table: linked.name })}</p>
          {linked.copy === 'another' && <p>{t('Somebody else syncs this table into this base. A link can only lead to a copy that you keep yourself, so bringing it along makes a second one.')}</p>}
          <FilterFormContext value={form}>
            <Bring into={base} main={main} tableId={linked.tableId} wanted={wanted} coming={new Set([source.table.id, linked.tableId])} onChange={(next) => { setProblem(null); setAlong(new Map([[linked.tableId, next]])); }} />
          </FilterFormContext>
          {mayGoBack && <Check checked={goesBack} onChange={setGoesBack} hint={t('Whoever changes the link here then changes it in the other base too.')}>{t('Changes of "{field}" go back', { field: field.name })}</Check>}
        </div>
      ) : (
        <div className={styles['part']}>
          <section className={styles['part']} aria-label={t('What changes here')}>
            <h3>{t('What changes here')}</h3>
            <p>{t('"{field}" stays the same field, but has links instead of a text. Views, filters and automations that use it stay too. Those that compare it with a text may no longer fit, so look at them afterwards.',
              { field: field.name })}</p>
            <p><Button onClick={() => { setShowsUses(true); }}>{t('See what uses it')}</Button></p>
            {more.length > 0 && <p>{t('These become links too, because they have names of the same table: {fields}', { fields: list(more) })}</p>}
            {goesBack ? <p className={styles['notice']}>{t('Everybody who can edit "{field}" here changes the source with it.', { field: field.name })}</p> : <p>{t('The link can only be changed in the other base.')}</p>}
            {sync.names.some(({ namesFieldId }) => namesFieldId === field.id) && <p>{t('A link here follows these names. It stays with all it has, but follows no longer.')}</p>}
          </section>
          <Summary into={base} tables={others.map((one) => ({ ...one, name: one.source.table.name }))} />
        </div>
      )}
      <FormError>{problem ?? error}</FormError>
      {showsUses && <DependenciesDialog baseId={base.id} field={field} onClose={() => { setShowsUses(false); }} />}
    </Dialog>
  );
}
