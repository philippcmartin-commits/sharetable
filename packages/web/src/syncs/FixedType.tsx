import { t } from '@toastable/shared';
import type { FieldType } from '@toastable/shared';
import { FIELD_ICONS, FIELD_NAMES } from '../fields/fieldTypes.ts';
import { nowText } from '../fields/zones.ts';
import { Icon } from '../parts/Icon.tsx';
import styles from '../structure/settings/Settings.module.css';

/** In place of the choice of a type, for a field that comes from another base. `takesOptions`: new options reach the source. */
export const FixedType = ({ type, zone, takesOptions }: { type: FieldType; /** In which its times are shown, null for a field without any. */ zone: string | null; takesOptions: boolean }) => (
  <div className={styles['setting']}>
    <span className={styles['label']}>{t('Type')}</span>
    <span className={styles['check']}><Icon name={FIELD_ICONS[type]} />{FIELD_NAMES[type]}</span>
    <p>{takesOptions ? t('This field comes from another base. You can add options here, and they appear there too. Everything else about its type is changed there.')
      : t('This field comes from another base. Its type and options are changed there. Name and description are yours.')}</p>
    {zone && <p>{t('Shows times in this zone: {zone}. That is chosen in the source or in the sync.', { zone: zone.replaceAll('_', ' ') })} {nowText(zone)}</p>}
  </div>
);
