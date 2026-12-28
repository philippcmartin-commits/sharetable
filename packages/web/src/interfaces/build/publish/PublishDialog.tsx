import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { Id, PublishPlan } from '@sharetable/shared';
import { messageOf } from '../../../api/ApiError.ts';
import { call } from '../../../api/call.ts';
import { FilterFormContext, useFilterForm } from '../../../filter/filterForm.ts';
import { Button } from '../../../parts/Button.tsx';
import { Dialog } from '../../../parts/Dialog.tsx';
import { FormError } from '../../../parts/FormError.tsx';
import { Loading } from '../../../parts/Loading.tsx';
import { useLoad } from '../../../parts/useLoad.ts';
import { useSubmit } from '../../../parts/useSubmit.ts';
import { wouldOpen } from '../../../state/openQuestion.ts';
import { useBuilding } from '../building.ts';
import { changesFor } from './changes.ts';
import { closedPages, givenBy, givenWords, givesChanges, overviewWords, tableName } from './given.ts';
import { Outside } from './Outside.tsx';
import { decided } from './decided.ts';
import type { Chosen } from './decided.ts';
import styles from './Publish.module.css';

const GAPS = { choice: t('Say for each table what people from outside see.'), condition: t('A table still has no condition. Add one, or choose something else for it.') } as const;

const BY_LINK: Readonly<Record<NonNullable<PublishPlan['links']>, string>> = {
  shown: t('Whoever has a link to this page sees at once what it shows then. A link knows no groups, so their limits don’t count there.'),
  leftOut: t('This page is left out of its links then, until somebody who may share it looks at it and confirms it.'),
  otherKind: t('This page is left out of its links then, because they don’t show a page of this kind.'),
};

/** Says before publishing what readers get, because a page opens records also for people who can't open the table. Whoever has only the interface is limited right here. */
export function PublishDialog({ onPublish, onClose }: { /** `open`: tables that people from outside may see whole. */ onPublish: (open: Id<'table'>[]) => Promise<void>; onClose: () => void }) {
  const { base, inside, config, state: { view }, pageId } = useBuilding();
  const place = { baseId: base.id, interfaceId: inside.id, pageId };
  const plan = useLoad(`${pageId} ${view.revision}`, () => call('planPublishing', { params: place, body: { ifRevision: view.revision } }));
  const [chosen, setChosen] = useState<Chosen>({});
  const [isMeant, setMeant] = useState(false);
  const [gap, setGap] = useState<keyof typeof GAPS | null>(null);
  const { form, isComplete } = useFilterForm();
  const { busy, submit, error } = useSubmit(async () => {
    if (!plan.data || !isComplete()) return;
    const { gap: missing, rules, open } = decided(plan.data, chosen, isMeant);
    setGap(missing);
    if (missing) return;
    try {
      // The limits first, so there is no moment without them.
      for (const body of rules) await call('setRecordRule', { params: { baseId: base.id }, body: { ...body, open: [] } });
      await onPublish(open);
    } catch (failed) {
      // Somebody else got the interface meanwhile, or another rule lets everything through. What is there now is shown, and asked anew.
      if (rules.length > 0 || wouldOpen(failed).length > 0) { setChosen({}); setMeant(false); plan.reload(); }
      throw failed;
    }
    onClose();
  });
  const all = givenBy(config);
  const changes = view.published ? changesFor(view.published, config, base) : null;
  const others = inside.pages.filter(({ id }) => id !== pageId);
  const closed = closedPages(config, others);
  const overview = config.type === 'overview' ? overviewWords(config, others) : [];
  return (
    <Dialog size="l" title={t('Publish "{name}"', { name: view.name })} onClose={onClose} onSubmit={submit} actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit"
      busy={busy} disabled={!plan.data}>{t('Publish')}</Button></>}>
      {changes && <section className={styles['part']}><h3>{t('What changes for readers')}</h3><ul>{changes.map((line) => <li key={line}>{line}</li>)}</ul></section>}
      {!changes && <p>{t('Readers don\'t have this page yet. Everybody with a role on {name} can open it then.', { name: inside.name })}</p>}
      {all.length > 0 && (
        <section className={styles['part']}>
          <h3>{t('What readers get')}</h3>
          {all.map((given) => <div key={given.tableId}><h4>{tableName(base, given.tableId)}</h4><ul>{givenWords(given, base).map((line) => <li key={line}>{line}</li>)}</ul></div>)}
          <p className={styles['note']}>{all.length === 1 ? t('That also holds for people who can\'t open the table behind the page.') : t('That also holds for people who can\'t open the tables behind the page.')}{givesChanges(config)
            && ` ${t('Whoever has a role that only reads can\'t change anything here either.')}`}</p>
        </section>
      )}
      {overview.length > 0 && <section className={styles['part']}><h3>{t('What readers get')}</h3><ul>{overview.map((line) => <li key={line}>{line}</li>)}</ul></section>}
      {closed.length > 0 && <p className={styles['note']}>{t('Not published yet, so readers don\'t get there from here: {pages}.', { pages: closed.map(({ name }) => name).join(', ') })}</p>}
      {plan.state === 'loading' && <Loading what={t('Looking who would see it')} />}
      {plan.data && <FilterFormContext value={form}>
        <Outside plan={plan.data} base={base} chosen={chosen} onChosen={(next) => { setChosen(next); setGap(null); }} isMeant={isMeant} onMeant={(next) => { setMeant(next); setGap(null); }} />
      </FilterFormContext>}
      {plan.data?.links && <section className={styles['part']}><h3>{t('For everybody with a link')}</h3><p>{BY_LINK[plan.data.links]}</p></section>}
      <FormError>{gap ? GAPS[gap] : error ?? (plan.state === 'failed' ? messageOf(plan.error) : null)}</FormError>
    </Dialog>
  );
}
