import { t } from '@sharetable/shared';
import type { SessionInfo } from '@sharetable/shared';
import { Button } from '../parts/Button.tsx';
import { Icon } from '../parts/Icon.tsx';
import { Say } from '../parts/Say.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { stopViewAs } from '../state/viewAs.ts';
import styles from './ViewingAs.module.css';

/** Above every page, on every screen: otherwise one forgets it and wonders what is missing. */
export function ViewingAs({ as }: { as: NonNullable<SessionInfo['viewingAs']> }) {
  const { busy, submit, error } = useSubmit(stopViewAs);
  return (
    <div role="region" aria-label={t('Seen as someone else')} className={styles['bar']}>
      <Icon name="eye" />
      <p>{as.userId === null ? t('You see this as somebody will who gets it with what you entered. You can’t change anything here, and nothing is shared yet.')
        : <Say text="You see this base as {person}. You can't change anything." person={<strong>{as.name}</strong>} />}{error !== null && <span role="alert"> {error}</span>}</p>
      <Button busy={busy} onClick={submit}>{t('Stop|seeing as somebody')}</Button>
    </div>
  );
}
