import { t } from '@toastable/shared';
import { Go } from '../../../shell/Go.tsx';
import { signedInAs } from '../../../state/session.ts';
import styles from './Links.module.css';

/** `mayCreate`: only where tables are shared in one step. Otherwise the pages say it. */
export interface LinkRights { mayChange: boolean; mayCreate?: boolean; mayDelete: boolean }

/** What people without an account may do besides looking. `isAllowed`: the switch for the whole installation. */
export function RightsChoice<R extends LinkRights>({ rights, isAllowed, onChange }: { rights: R; isAllowed: boolean; onChange: (rights: R) => void }) {
  const isOn = isAllowed && rights.mayChange;
  const hasCreate = rights.mayCreate !== undefined;
  return (
    <fieldset className={styles['pages']}>
      <legend>{t('What people with the link may do')}</legend>
      <label className={styles['check']}>
        <input type="checkbox" checked={isOn} disabled={!isAllowed} onChange={({ target }) => { onChange({ ...rights, mayChange: target.checked, ...(hasCreate ? { mayCreate: false } : {}), mayDelete: false }); }} />
        <span>{t('Not only look, but also change something')}</span>
      </label>
      {isOn && (
        <>
          <p className={styles['inner']}>{hasCreate ? t('They can fill in the fields above that somebody can fill in. Fields with people and files can only be looked at.')
            : t('They can do what the pages let people do: fill in the fields that can be changed there, and make records where the page allows it. Fields with people and files, comments and buttons stay closed.')}</p>
          {hasCreate && <label className={styles['inner']}><input type="checkbox" checked={rights.mayCreate} onChange={({ target }) => { onChange({ ...rights, mayCreate: target.checked }); }} /><span>{t('Create records')}</span></label>}
          <label className={styles['inner']}><input type="checkbox" checked={rights.mayDelete} onChange={({ target }) => { onChange({ ...rights, mayDelete: target.checked }); }} />
            <span>{hasCreate ? t('Move records to the trash') : t('Move records to the trash, where the page allows it')}</span></label>
        </>
      )}
      {!isAllowed && <ChangesOff />}
    </fieldset>
  );
}
function ChangesOff() {
  return (
    <div role="note" className={styles['notice']}>
      <p>{t('Changing something by link is switched off for this Toastable, so links only show their pages.')}</p>
      {signedInAs()?.canManageSettings === true ? <p><Go to={{ page: 'admin', section: 'settings' }}>{t('Allow it in the settings, under “Interfaces by link”')}</Go></p>
        : <p>{t('Whoever manages its settings can allow it there, under “Interfaces by link”.')}</p>}
    </div>
  );
}
