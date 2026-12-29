import { t } from '@toastable/shared';
import type { Id, SyncOffer, TableDescription } from '@toastable/shared';
import { FIELD_ICONS } from '../../fields/fieldTypes.ts';
import { Button } from '../../parts/Button.tsx';
import { Icon } from '../../parts/Icon.tsx';
import { HOW } from '../words.ts';
import { namingField, withChosen, zoned } from './draft.ts';
import type { Offered, SyncDraft } from './draft.ts';
import { ZonesChoice } from './ZonesChoice.tsx';
import styles from './Making.module.css';

interface Props { /** The table whose link brings this one along. */ broughtBy?: TableDescription | undefined; table: TableDescription; fields: readonly Offered[];
  /** Of the two bases. */ zones: SyncOffer['zones']; draft: SyncDraft; onChange: (draft: SyncDraft) => void }
/** Which fields come along, with what each becomes. One that can't says why. */
export function FieldsChoice({ broughtBy, table, fields, zones, draft, onChange }: Props) {
  const able = fields.filter(({ mayTake }) => mayTake);
  const naming = namingField(fields, draft.chosen, table.primaryFieldId);
  const takeAll = (): void => { onChange(able.reduce((now, field) => (now.chosen.has(field.id) ? now : withChosen(now, field, true)), draft)); };
  const iconOf = (id: Id<'field'>) => FIELD_ICONS[table.fields.find((field) => field.id === id)?.type ?? 'text'];
  const asked = zoned(fields, draft);
  return (<>
    <fieldset className={styles['fields']}>
      <legend>{t('Fields that come along')}</legend>
      <p>{t('Whoever can open the copy sees these fields there. A field that somebody adds to the source later never comes along by itself.')}</p>
      <div className={styles['all']}><Button look="quiet" disabled={able.every(({ id }) => draft.chosen.has(id))} onClick={takeAll}>{t('Choose all')}</Button></div>
      <ul>
        {fields.map((field) => (
          <li key={field.id} data-closed={!field.mayTake || undefined}>
            <label>
              <input type="checkbox" checked={draft.chosen.has(field.id)} disabled={!field.mayTake && !draft.chosen.has(field.id)} onChange={({ target }) => { onChange(withChosen(draft, field, target.checked)); }} />
              <Icon name={iconOf(field.id)} size={14} /><span><strong>{field.name}</strong><small>{lineOf(field, broughtBy)}{field === naming && <b>{t('Names the records')}</b>}</small></span>
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
    {zones && <ZonesChoice zones={zones} fields={asked} mayWrite={asked.some(({ zone }) => zone?.mayWrite === true)} picks={draft.picks} onChange={(picks) => { onChange({ ...draft, picks }); }} />}
  </>);
}
function lineOf({ how, mayTake, link }: Offered, broughtBy: TableDescription | undefined): string {
  if (how === null) return t('It can\'t come along, because a button only works in its own base');
  if (!mayTake) return t('It can\'t come along, because you don\'t see everything that it shows');
  return broughtBy && link?.tableId === broughtBy.id ? t('A link to "{table}", the other end of the one that brings this table', { table: broughtBy.name }) : HOW[how];
}
