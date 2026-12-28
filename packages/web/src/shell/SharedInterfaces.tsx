import { t } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { InterfaceTiles } from '../interfaces/InterfaceTiles.tsx';
import { Failed, Loading } from '../parts/Loading.tsx';
import { useLoad } from '../parts/useLoad.ts';
import styles from './Home.module.css';

/** In the list of workspaces: the interfaces of a base of which this person has nothing else. Not the name of that base, because the server doesn't say it. */
export function SharedInterfaces({ base, hasTitle }: { base: { id: Id<'base'> }; hasTitle: boolean }) {
  const loaded = useLoad(base.id, async () => (await call('listInterfaces', { params: { baseId: base.id } })).interfaces);
  return (
    <div className={styles['interfaces']}>
      {hasTitle && <h3>{t('Interfaces')}</h3>}
      {loaded.state === 'failed' ? <Failed error={loaded.error} onRetry={loaded.reload} /> : loaded.state === 'loading' ? <Loading /> : <InterfaceTiles interfaces={loaded.data} />}
    </div>
  );
}
