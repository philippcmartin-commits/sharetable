import { t } from '@sharetable/shared';
import { Go } from '../shell/Go.tsx';
import type { Purpose } from '../state/place.ts';
import { stateOf } from './steps.ts';
import type { Facts, StepName } from './steps.ts';
import { PURPOSE_TEXTS } from './texts.ts';
import styles from './FirstSteps.module.css';

/** What is still missing, and what that means. Only what the server says, nothing that nobody has tried. */
export function End({ steps, facts, purpose }: { steps: readonly StepName[]; facts: Facts; purpose: Purpose }) {
  const missing = steps.filter((step) => stateOf(step, facts) !== 'done');
  return (
    <>
      <p>{missing.length === 0 ? t('Every step is done.') : t('You can come back to these at any time, under “Users and settings”, “First steps”.')}</p>
      {missing.length > 0 && <ul className={styles['missing']}>{missing.map((step) => <li key={step}>{textOf(step, facts)}</li>)}</ul>}
      {steps.includes('backups') && !facts.backups.hasPassword && facts.backups.folders.length > 0 && <p>{t('The backups have no password. Whoever gets at the folder can read everything.')}</p>}
      <p className={styles['small']}>{t('This computer: {what}.', { what: PURPOSE_TEXTS[purpose].title })} <Go to={{ page: 'firstSteps', purpose: null, step: null, secret: '' }}>{t('It is something else')}</Go></p>
    </>
  );
}
function textOf(step: StepName, facts: Facts): string {
  const isBegun = stateOf(step, facts) === 'begun';
  switch (step) {
    case 'account': return '';
    case 'others': return isBegun ? t('Others can’t come in yet, although the network is switched on. The step says why.') : t('Nobody can come in from another computer yet.');
    case 'awake': return isBegun ? t('Staying awake is switched on, but the system hasn’t agreed so far.') : t('This computer may go to sleep, and then nobody reaches ShareTable.');
    case 'backups': return isBegun ? t('There is a folder for backups, but no good one has been made yet, or the last one failed.') : t('There are no backups. If this computer breaks, everything in ShareTable is gone.');
    case 'workspace': return t('There is no workspace yet.');
  }
}
