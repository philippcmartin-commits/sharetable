import { useCallback } from 'react';
import { t } from '@toastable/shared';
import { Toasts } from '../../parts/Toasts.tsx';
import { ErrorBoundary } from '../../shell/ErrorBoundary.tsx';
import { AskDelete } from '../../view/AskDelete.tsx';
import { Unsettled } from '../../view/Unsettled.tsx';
import { LinkView } from './LinkView.tsx';
import { useAddress } from './place.ts';
import styles from './LinkView.module.css';

/** What `/v` shows, without the app around it. No session is asked for. */
export default function LinkPage() {
  const { secret, at, go } = useAddress();
  const named = useCallback((name: string): void => { document.title = name || t('Shared page'); }, []);
  // What couldn't be saved stays on the screen, also when the link is closed in the meantime.
  return <><main className={styles['window']}><Unsettled /><ErrorBoundary key={secret}><LinkView key={secret} secret={secret} at={at} go={go} onNamed={named} /></ErrorBoundary></main><AskDelete /><Toasts /></>;
}
