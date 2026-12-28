import { SCOPED_PERMISSIONS, t } from '@sharetable/shared';
import type { Explanation, Reason } from '@sharetable/shared';
import { PERMISSION_TEXTS } from '../admin/permissionTexts.ts';
import styles from './Check.module.css';

export const Reasons = ({ reasons }: { reasons: readonly Reason[] }) => (
  <ul className={styles['reasons']}>
    {reasons.map((reason, index) => <li key={`${reason.grantId ?? reason.text}-${index}`}>{reason.text}</li>)}
  </ul>
);
/** Everything one can be allowed, with the grants that decide. */
export function Permissions({ permissions }: Pick<Explanation, 'permissions'>) {
  return (
    <div className={styles['tableWrap']}>
      <table className={styles['table']}>
        <thead>
          <tr><th scope="col">{t('Right')}</th><th scope="col">{t('Allowed')}</th><th scope="col">{t('Why')}</th></tr>
        </thead>
        <tbody>
          {SCOPED_PERMISSIONS.map((permission) => {
            const decision = permissions[permission];
            return (
              <tr key={permission}>
                <th scope="row">{PERMISSION_TEXTS[permission].label}</th>
                <td>{decision.allowed ? t('Allowed') : t('Not allowed')}</td>
                <td><Reasons reasons={decision.reasons} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
