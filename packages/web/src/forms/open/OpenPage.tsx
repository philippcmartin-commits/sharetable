import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { t } from '@sharetable/shared';
import type { FormView } from '@sharetable/shared';
import { Failed, Loading } from '../../parts/Loading.tsx';
import { ErrorBoundary } from '../../shell/ErrorBoundary.tsx';
import { Filling } from '../fill/Filling.ts';
import { FormFill } from '../fill/FormFill.tsx';
import { isClosed, wayByLink } from './wayByLink.ts';
import styles from './OpenPage.module.css';

const follow = (listener: () => void): (() => void) => { addEventListener('hashchange', listener); return () => { removeEventListener('hashchange', listener); }; };
/** A form for whoever has the link, without the app around it. The secret stands behind the "#", which no browser sends along. */
export default function OpenPage() {
  const secret = useSyncExternalStore(follow, () => location.hash.slice(1));
  return <main className={styles['page']}><ErrorBoundary key={secret}><FormByLink secret={secret} /></ErrorBoundary></main>;
}

type Found = { state: 'loading' | 'closed' } | { state: 'failed'; error: unknown } | { state: 'open'; filling: Filling; form: FormView };
function FormByLink({ secret }: { secret: string }) {
  const trap = useRef<HTMLInputElement>(null);
  const [way] = useState(() => wayByLink(secret, () => trap.current?.value ?? ''));
  const [found, setFound] = useState<Found>({ state: secret ? 'loading' : 'closed' });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!secret) return undefined;
    let isHere = true;
    const show = (next: Found): void => { if (isHere) setFound(next); };
    way.read().then((form) => { show({ state: 'open', form, filling: new Filling(form, way, { address: location.search }) }); }, (error: unknown) => { show(isClosed(error) ? { state: 'closed' } : { state: 'failed', error }); });
    return () => { isHere = false; };
  }, [way, secret, turn]);
  const title = found.state === 'open' ? found.form.title : '';
  useEffect(() => { document.title = title || t('Form'); }, [title]);
  switch (found.state) {
    case 'loading': return <Loading />;
    case 'closed': return <div className={styles['closed']}><h1>{t('This form is closed')}</h1><p>{t('If you still want to answer, ask whoever gave you the link.')}</p></div>;
    case 'failed': return <Failed error={found.error} onRetry={() => { setFound({ state: 'loading' }); setTurn(turn + 1); }} />;
    case 'open': return (
      <FormFill filling={found.filling} way={way}>
        <div className={styles['trap']} aria-hidden="true"><label>{t('Leave this empty')}<input ref={trap} type="text" name="website" tabIndex={-1} autoComplete="off" /></label></div>
      </FormFill>
    );
  }
}
