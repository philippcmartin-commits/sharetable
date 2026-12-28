import { lazy, Suspense, useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, FieldDescription, FilterGroup, Id, SyncView } from '@sharetable/shared';
import { fieldIn } from '../fields/look.ts';
import { filterWords } from '../interfaces/filterWords.ts';
import { Button } from '../parts/Button.tsx';
import { Loading } from '../parts/Loading.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { may } from '../structure/rights.ts';
import { whyNotReal } from './linking/items.ts';
import type { Linking } from './linking/items.ts';
import { readOther } from './otherBase.ts';
import { HOW } from './words.ts';
import styles from './Syncs.module.css';

const LinkingDialog = lazy(() => import('./linking/LinkingDialog.tsx'));
const UNSEEN = t('A field that you can\'t see');
/** Which fields go along, what they are on both sides, and which records. */
export function SyncContents({ base, sync, onChanged }: { base: BaseDescription; sync: SyncView; onChanged: () => void }) {
  const [asking, setAsking] = useState<{ field: FieldDescription; what: Linking } | null>(null);
  const table = sync.direction === 'in' ? base.tables.find(({ id }) => id === sync.copy?.tableId) : undefined;
  const ask = (id: Id<'field'>, what: Linking, words: string) => { const field = fieldIn(base, id); return field && <Button onClick={() => { setAsking({ field, what }); }}>{words}</Button>; };
  const mayLink = table !== undefined && may(base, 'access.manage') && may(base, 'schema.manage');
  const other = sync.direction === 'in' ? sync.source : sync.copy;
  // Without the other side the own names are enough.
  const loaded = useLoad(`other-${other?.baseId}`, () => (other ? readOther(other.baseId).catch(() => null) : Promise.resolve(null)));
  if (loaded.state === 'loading') return <Loading what={t('Loading the fields')} />;
  const [source, copy] = sync.direction === 'in' ? [loaded.data, base] : [base, loaded.data];
  const nameIn = (where: BaseDescription | null, id: Id<'field'> | null): string => (where && id ? fieldIn(where, id)?.name : undefined) ?? UNSEEN;
  return (
    <div className={styles['contents']}>
      <div className={styles['scroll']} tabIndex={0} role="region" aria-label={t('Fields of this sync')}>
        <table>
          <thead><tr><th scope="col">{t('In the source')}</th><th scope="col">{t('In the copy')}</th><th scope="col">{t('What it is there')}</th><th scope="col">{t('Goes back')}</th></tr></thead>
          <tbody>
            {sync.fields.map(({ sourceFieldId, fieldId, how, goesBack }, index) => (
              <tr key={fieldId ?? sourceFieldId ?? index}><td>{nameIn(source, sourceFieldId)}</td><td>{nameIn(copy, fieldId)}</td><td>{HOW[how]}
                {mayLink && how === 'names' && fieldId && <span>{whyNotReal(table, fieldId) === undefined && ask(fieldId, 'real', t('Make it a real link'))}{ask(fieldId, 'names', t('Link these names to a table here'))}</span>}
              </td><td>{goesBack ? t('Yes') : t('No')}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      {sync.hasHiddenFields && <p>{t('Other fields come along too. You can\'t see them in either base, or they are gone.')}</p>}
      {table && sync.names.length > 0 && <><h4>{t('Links that follow names')}</h4><ul>{sync.names.map(({ fieldId, namesFieldId, makes }) => (
        <li key={fieldId}>
          <Follows makes={makes} link={nameIn(base, fieldId)} names={nameIn(base, namesFieldId)} />
          {' '}{mayLink && ask(fieldId, 'stop', t('Stop following'))}
        </li>
      ))}</ul></>}
      <h4>{t('Records')}</h4>
      {sync.hasHiddenConditions ? <p>{t('Only records that match conditions. They use a field that you can\'t see, or one that is gone.')}</p>
        : sync.conditions ? <Conditions group={sync.conditions} base={source} /> : <p>{t('All records.')}</p>}
      {asking && table && <Suspense><LinkingDialog base={base} table={table} field={asking.field} what={asking.what} onClose={() => { setAsking(null); onChanged(); }} /></Suspense>}
    </div>
  );
}
const Follows = ({ makes, link, names }: { makes: boolean; link: string; names: string }) => (makes ? t('"{link}" follows the names in "{names}". Names without a record get one.', { link, names })
  : t('"{link}" follows the names in "{names}".', { link, names }));
function Conditions({ group, base }: { group: FilterGroup; base: BaseDescription | null }) {
  return (
    <>
      <p>{group.match === 'all' ? t('Records that match all of these:') : t('Records that match one of these:')}</p>
      <ul>
        {group.items.map((item, index) => {
          if ('items' in item) return <li key={index}><Conditions group={item} base={base} /></li>;
          const field = base && fieldIn(base, item.fieldId);
          return <li key={index}>{field && base ? <><strong>{field.name}</strong> {filterWords(item, field, base)}</> : UNSEEN}</li>;
        })}
      </ul>
    </>
  );
}
