import type { ReactNode } from 'react';
import { t } from '@sharetable/shared';
import { messageOf } from '../api/ApiError.ts';
import { Button } from '../parts/Button.tsx';
import { Say } from '../parts/Say.tsx';
import { useStore } from '../state/store.ts';
import type { TableData } from '../table/TableData.ts';
import styles from './Notices.module.css';

const bold = (words: ReactNode) => <strong>{words}</strong>;
/** The newest list couldn't be fetched, but the one from before is still on the screen. Without this line it would look like the answer to a search or filter. The same for places that stay empty. */
export function Outdated({ data }: { data: TableData }) {
  const { head, error, isOutdated, isOpening } = useStore(data.state);
  if (!head || (!isOutdated && error === null)) return null;
  return (
    <div role="alert" className={styles['notice']}>
      <p>{isOutdated ? <Say text="<strong>These records are from before.</strong> The newest ones could not be fetched: {why}" strong={bold} why={messageOf(error)} />
        : <Say text="<strong>Some records could not be fetched:</strong> {why}" strong={bold} why={messageOf(error)} />}</p>
      <Button look="quiet" onClick={() => { if (!isOpening) void data.reopen(); }}>{isOpening ? t('Trying…') : t('Try again')}</Button>
    </div>
  );
}
