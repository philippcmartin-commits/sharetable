import type { ReactNode } from 'react';
import { t } from '@sharetable/shared';
import type { Id, UsableExtension } from '@sharetable/shared';
import { Failed, Loading } from '../../parts/Loading.tsx';
import { Select } from '../../parts/Select.tsx';
import { Say } from '../../parts/Say.tsx';
import { Go } from '../../shell/Go.tsx';
import { useWorkspaces } from '../../state/places.ts';
import { Setting } from '../../structure/settings/Setting.tsx';
import styles from './Choosing.module.css';
import { useUsable } from './usable.ts';

/** For something new: which extension it begins with. What it gets is decided afterwards. */
export function ExtensionToAdd({ baseId, chosen, onChange }: { baseId: Id<'base'>; chosen: UsableExtension | null; onChange: (extension: UsableExtension | null) => void }) {
  const { all, error, reload } = useUsable(baseId);
  const workspace = useWorkspaces().data?.find(({ bases }) => bases.some(({ id }) => id === baseId));
  const link = (words: ReactNode): ReactNode => (workspace ? <Go to={{ page: 'extensions', workspaceId: workspace.id, extensionId: null }}>{words}</Go> : words);
  if (error) return <Failed error={error} onRetry={reload} />;
  if (!all) return <Loading />;
  if (all.length === 0) return <p className={styles['soft']}><Say text="Nobody has published an extension in this workspace yet. They are written on the page <link>Extensions</link> of the workspace." link={link} /></p>;
  return (
    <>
      <Setting label={t('Extension')} hint={chosen?.description || t('What it may see and change is decided in the next step.')}>
        <Select<string> label={t('Extension')} value={chosen?.id ?? ''} options={[['', t('Choose an extension')],
          ...all.map(({ id, name }) => [id, name] as const)]} onChange={(id) => { onChange(all.find((one) => one.id === id) ?? null); }} />
      </Setting>
      <p className={styles['soft']}><Say text="More about each stands on the page <link>Extensions</link> of the workspace." link={link} /></p>
    </>
  );
}
