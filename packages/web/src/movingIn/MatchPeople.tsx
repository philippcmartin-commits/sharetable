import { t } from '@sharetable/shared';
import { Check } from '../structure/settings/Setting.tsx';
import styles from './MovingIn.module.css';

/** `checked`: whoever has the same email address here is taken for the same person. */
export const MatchPeople = ({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) => (
  <section className={styles['part']} aria-label={t('People')}>
    <h3>{t('People')}</h3>
    <Check checked={checked} onChange={onChange}
      hint={checked
        ? t('Records that name somebody then belong to the account in this workspace with the same email address. That gives nobody access to the new base. All others come along as names.')
        : t('Everybody in the records comes along as a name only.')}>
      {t('Match people with the accounts here')}</Check>
  </section>
);
