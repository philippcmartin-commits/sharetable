import { t } from '@sharetable/shared';
import type { BaseDescription, ExtensionUse, UsableVersions } from '@sharetable/shared';
import { Button } from '../../parts/Button.tsx';
import { Failed } from '../../parts/Loading.tsx';
import { Select } from '../../parts/Select.tsx';
import { Setting } from '../../structure/settings/Setting.tsx';
import { suggestUse, versionOf, withVersion } from './chosen.ts';
import { newNeeds, otherNeeds } from './needsWords.ts';
import { useUsable } from './usable.ts';
import styles from './Choosing.module.css';

interface WhichProps { base: BaseDescription; use: ExtensionUse; versions: UsableVersions | null; isLoading: boolean; onChange: (make: (now: ExtensionUse) => ExtensionUse, label: string) => void }
/** Which extension, and which version of it. */
export function WhichExtension({ base, use, versions, isLoading, onChange }: WhichProps) {
  const { all, error, reload } = useUsable(base.id);
  const known = all?.find(({ id }) => id === use.extensionId);
  const list = versions?.versions ?? [];
  const current = versionOf(use, list);
  const newer = use.version === 'newest' ? [] : list.filter(({ version }) => version > Number(use.version));
  if (error) return <Failed error={error} onRetry={reload} />;
  const choose = (id: string): void => {
    const next = all?.find((one) => one.id === id);
    if (next) onChange(() => suggestUse(next.id, next.newest, next.manifest, base), t('another extension'));
  };
  const isGone = use.extensionId !== null && all !== null && !isLoading && !known;
  return (
    <>
      <Setting label={t('Extension')} hint={isGone ? t('The one that was chosen was deleted, or belongs to another workspace.') : known?.description || undefined}>
        <Select<string> label={t('Extension')} value={known ? known.id : ''} onChange={choose} options={[...(known ? [] : [['', all ? t('Choose an extension') : '…'] as const]), ...(all ?? []).map(({ id, name }) => [id, name] as const)]} />
      </Setting>
      {all?.length === 0 && <p className={styles['soft']}>{t('Nobody has published an extension in this workspace yet. They are written on the page “Extensions” of the workspace.')}</p>}
      {known && list.length > 0 && (
        <Setting label={t('Version')} hint={use.version === 'newest' ? t('Whatever is published next runs here at once, without anybody looking at it here. Choose this only if you trust everybody who may write extensions.')
          : t('It stays with this version until somebody chooses another one here.')}>
          <Select<string> label={t('Version')} value={String(use.version)} onChange={(id) => {
            const version = id === 'newest' ? id : Number(id);
            const next = versionOf({ version }, list);
            if (next) onChange((now) => withVersion(now, version, next.manifest), t('another version'));
          }}
            options={[...(current ? [] : [[String(use.version), t('A version that is gone')] as const]), ...list.map(({ version }) => [String(version), t('Version {version}', { version: String(version) })] as const),
              ['newest', t('Always the newest')]]} />
        </Setting>
      )}
      {newer.length > 0 && current && <Newer current={current} newer={newer} onTake={() => { const [next] = newer; if (next) onChange((now) => withVersion(now, next.version, next.manifest), t('the new version')); }} />}
    </>
  );
}
type Version = UsableVersions['versions'][number];
/** What is new, before somebody takes it. Newest first. */
function Newer({ current, newer, onTake }: { current: Version; newer: readonly Version[]; onTake: () => void }) {
  const [next] = newer;
  if (!next) return null;
  const [needs, others] = [newNeeds(current.manifest.needs, next.manifest.needs), otherNeeds(current.manifest.needs, next.manifest.needs)];
  return (
    <div role="status" className={styles['newer']}>
      <p><strong>{t('Version {version} is there.', { version: String(next.version) })}</strong></p>
      {newer.map(({ version, note }) => note.trim() !== '' && <p key={version} className={styles['note']}>{newer.length > 1 && <strong>{t('Version {version}:', { version: String(version) })} </strong>}{note}</p>)}
      {needs.length > 0 ? <><p>{t('What it asks for in addition. It gets nothing of it before you choose it here:')}</p><ul>{needs.map((one) => <li key={one}>{one}</li>)}</ul></> : <p>{t('It asks for nothing more than now.')}</p>}
      {others.length > 0 && <ul>{others.map((one) => <li key={one}>{one}</li>)}</ul>}
      <Button onClick={onTake}>{t('Take version {version}', { version: String(next.version) })}</Button>
    </div>
  );
}
