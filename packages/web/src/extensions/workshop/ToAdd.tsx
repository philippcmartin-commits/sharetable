import { t } from '@sharetable/shared';
import type { UsableExtension, WorkspaceSummary } from '@sharetable/shared';
import { ApiError } from '../../api/ApiError.ts';
import { call } from '../../api/call.ts';
import { Empty, Failed, Loading } from '../../parts/Loading.tsx';
import { useLoad } from '../../parts/useLoad.ts';
import { newNeeds } from '../choosing/needsWords.ts';
import styles from './Workshop.module.css';

/** What is published is told to whoever builds in a base. So the bases are asked until one answers. null: this person builds nowhere here. */
async function usableIn({ bases }: WorkspaceSummary): Promise<UsableExtension[] | null> {
  for (const { id, onlyInterfaces } of bases) {
    if (onlyInterfaces) continue;
    try { return (await call('listUsableExtensions', { params: { baseId: id } })).extensions; } catch (error) { if (!(error instanceof ApiError) || (error.code !== 'notFound' && error.code !== 'notAllowed')) throw error; }
  }
  return null;
}
/** For people who don't write extensions: what they can add, without the code. */
export function ToAdd({ workspace }: { workspace: WorkspaceSummary }) {
  const loaded = useLoad(workspace.id, () => usableIn(workspace));
  return (
    <div className={styles['page']}>
      <header><h1>{t('Extensions of {name}', { name: workspace.name })}</h1></header>
      <p>{t('You can add these to a page of an interface or to a base, where you may build. Writing them needs the right “Extensions” in this workspace.')}</p>
      {loaded.state === 'failed' ? <Failed error={loaded.error} onRetry={loaded.reload} /> : loaded.state === 'loading' ? <Loading />
        : loaded.data === null ? <Empty title={t('Nothing to add')}><p>{t('You don\'t build pages or tables in this workspace, so there is nothing that you could add an extension to.')}</p></Empty>
        : loaded.data.length === 0 ? <Empty title={t('No extensions yet')}><p>{t('Nobody has published one in this workspace.')}</p></Empty>
        : <ul className={styles['list']}>{loaded.data.map(({ id, name, description, newest, manifest }) => (
          <li key={id}><div className={styles['about']}><h2>{name}</h2><p className={styles['soft']}>{t('Version {version}', { version: String(newest) })}</p>{description && <p>{description}</p>}
            <details><summary>{t('What it asks for')}</summary><ul>{newNeeds(null, manifest.needs).map((one) => <li key={one}>{one}</li>)}</ul></details></div></li>
        ))}</ul>}
    </div>
  );
}
