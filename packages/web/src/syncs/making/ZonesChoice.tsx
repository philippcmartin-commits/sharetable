import { t } from '@toastable/shared';
import type { Id } from '@toastable/shared';
import { placeOf } from '../../fields/moments.ts';
import { exampleText } from '../../fields/zones.ts';
import { Check } from '../../structure/settings/Setting.tsx';
import { TimeZonePicker } from '../../structure/settings/TimeZonePicker.tsx';
import type { ZonePicks } from './zonePicks.ts';
import styles from './Making.module.css';

interface Props {
  /** The zones of the two bases. */ zones: { source: string; copy: string }; fields: readonly { id: Id<'field'>; name: string }[];
  /** This person may change the fields of the source. */ mayWrite: boolean; picks: ZonePicks; onChange: (picks: ZonePicks) => void;
}
/** Fields with a time that name no zone, while the clocks of the two bases differ. Nothing for none. */
export function ZonesChoice({ zones: { source, copy }, fields, mayWrite, picks, onChange }: Props) {
  if (fields.length === 0) return null;
  return (
    <fieldset className={styles['zones']}>
      <legend>{t('In which time zone the copy shows times')}</legend>
      <p>{t('The two bases have different time zones: {source} and {copy}. {example}', { source: placeOf(source), copy: placeOf(copy), example: exampleText(source, copy) })}</p>
      <p>{t('These fields name no time zone of their own. Whatever you choose, the moment stays the same.')}</p>
      <ul>
        {fields.map(({ id, name }) => (
          <li key={id}><span>{name}</span><TimeZonePicker label={t('Time zone of "{field}"', { field: name })} value={picks.zones.get(id) ?? null} none={t('As in the source: {zone}', { zone: placeOf(source) })}
            onChange={(zone) => { onChange({ ...picks, zones: new Map([...picks.zones, [id, zone]]) }); }} /></li>
        ))}
      </ul>
      <Check checked={mayWrite && picks.inSource} disabled={!mayWrite} onChange={(inSource) => { onChange({ ...picks, inSource }); }}
        hint={mayWrite ? t('Then it counts in the source as well, for every sync of these fields, and nobody is asked again.') : t('You may not change the fields of the source, so it only counts for this sync.')}>
        {t('Write it into the fields of the source')}
      </Check>
    </fieldset>
  );
}
