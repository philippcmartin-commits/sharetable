import { t } from '@sharetable/shared';
import type { SyncLack, SyncOffer } from '@sharetable/shared';
import { Check } from '../../structure/settings/Setting.tsx';
import { canAddOptions, withGoingBack, withWays } from './draft.ts';
import type { Offered, SyncDraft } from './draft.ts';
import { Ways } from './Ways.tsx';
import styles from './Making.module.css';

const WHY: Partial<Record<SyncLack, string>> = {
  sourceCreate: t('You may not create records in the source yourself, so this sync can\'t do it for others.'), sourceDelete: t('You may not delete records in the source yourself, so this sync can\'t do it for others.'),
  sourceStructure: t('You may not change the fields of the source yourself, so this sync can\'t do it for others.'),
};
interface Props { fields: readonly Offered[]; missingFor: SyncOffer['missingFor']; draft: SyncDraft; onChange: (draft: SyncDraft) => void }
/** Whether changes in the copy go back, and which. */
export function WaysChoice({ fields, missingFor, draft, onChange }: Props) {
  const chosen = fields.filter(({ id }) => draft.chosen.has(id));
  const able = chosen.filter(({ canGoBack }) => canGoBack);
  const extra = (key: 'mayCreate' | 'mayDelete' | 'mayAddOptions', text: string, hint: string) => {
    const [lack] = missingFor[key];
    return <Check checked={draft[key]} disabled={lack !== undefined && !draft[key]} hint={(lack && WHY[lack]) ?? hint} onChange={(is) => { onChange({ ...draft, [key]: is }); }}>{text}</Check>;
  };
  return (
    <div className={styles['part']}>
      <Ways label={t('Which way')} value={draft.isBothWays ? 'both' : 'one'} onChange={(way) => { onChange(withWays(draft, fields, way === 'both')); }} ways={[
        ['one', t('One way'), t('Changes in the source come to the copy. In the copy these fields can only be read.')],
        ['both', t('Both ways'), t('People who can edit the copy change the source with it, also if they can\'t open the source. If both sides change the same field at the same time, the source wins.')],
      ]} />
      {draft.isBothWays && (
        <>
          <fieldset className={styles['back']}>
            <legend>{t('Fields whose changes go back')}</legend>
            {able.length === 0 && <p>{t('None of the chosen fields can go back.')}</p>}
            {able.map(({ id, name, mayGoBack }) => (
              <Check key={id} checked={draft.goingBack.has(id)} disabled={!mayGoBack && !draft.goingBack.has(id)} hint={mayGoBack ? undefined : t('You may not change this field in the source yourself.')}
                onChange={(goesBack) => { onChange(withGoingBack(draft, id, goesBack)); }}>{name}</Check>
            ))}
            {able.length < chosen.length && <p>{t('Results and names of linked records never go back.')}</p>}
          </fieldset>
          <fieldset className={styles['back']}>
            <legend>{t('What else goes back')}</legend>
            {extra('mayCreate', t('New records too'), t('A record that somebody adds to the copy is made in the source as well.'))}
            {extra('mayDelete', t('Deleting too'), t('A record that somebody deletes in the copy goes to the trash of the source as well.'))}
            {(canAddOptions(draft, fields) || draft.mayAddOptions) && extra('mayAddOptions', t('New options too'), t('An option that somebody adds to a choice in the copy appears in the source as well.'))}
          </fieldset>
        </>
      )}
    </div>
  );
}
