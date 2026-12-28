import { useCallback } from 'react';
import { t } from '@sharetable/shared';
import { Toasts } from '../../parts/Toasts.tsx';
import { ErrorBoundary } from '../../shell/ErrorBoundary.tsx';
import { LinkView } from './LinkView.tsx';
import { useAddress } from './place.ts';
import styles from './LinkView.module.css';

/** What `/v` shows, without the app around it. No session is asked for. */
export default function LinkPage() {
  const { secret, at, go } = useAddress();
  const named = useCallback((name: string): void => { document.title = name || t('Shared page'); }, []);
  return <><main className={styles['window']}><ErrorBoundary key={secret}><LinkView key={secret} secret={secret} at={at} go={go} onNamed={named} /></ErrorBoundary></main><Toasts /></>;
}
