import { t } from '@sharetable/shared';
import type { BaseDescription, ExtensionUse } from '@sharetable/shared';
import { manifestFor, withSetting, withSource } from './chosen.ts';
import styles from './Choosing.module.css';
import { SettingsOf } from './SettingsOf.tsx';
import { SourceBox } from './SourceBox.tsx';
import type { useVersions } from './usable.ts';
import { WhichExtension } from './WhichExtension.tsx';

/** Everything about an extension in a base, one below the other. A page has the same parts in the groups of its settings. */
interface ConnectionProps { base: BaseDescription; use: ExtensionUse; versions: ReturnType<typeof useVersions>; onChange: (make: (now: ExtensionUse) => ExtensionUse) => void }
export function Connection({ base, use, versions: { of: versions, isLoading }, onChange }: ConnectionProps) {
  const manifest = manifestFor(use, versions?.versions ?? []);
  return (
    <>
      <WhichExtension base={base} use={use} versions={versions} isLoading={isLoading} onChange={onChange} />
      {manifest && <Needs base={base} use={use} manifest={manifest} onChange={onChange} />}
      <p className={styles['soft']}>{t('The extension sees the records and fields that you choose here, and nothing else. It can\'t reach the internet. Only use extensions of people whom you trust with what you choose.')}</p>
    </>
  );
}
type NeedsProps = { base: BaseDescription; use: ExtensionUse; manifest: NonNullable<ReturnType<typeof manifestFor>>; onChange: (make: (now: ExtensionUse) => ExtensionUse) => void };
/** Tables, fields and settings. */
export function Needs({ base, use, manifest, onChange }: NeedsProps) {
  return (
    <>
      {manifest.needs.tables.map((need) => (
        <SourceBox key={need.key} base={base} need={need} chosen={use.sources.find(({ key }) => key === need.key)} onTable={(next) => { onChange((now) => withSource(now, need.key, next)); }}
          onChange={(make) => { onChange((now) => { const one = now.sources.find(({ key }) => key === need.key); return one ? withSource(now, need.key, make(one)) : now; }); }} />
      ))}
      <SettingsOf manifest={manifest} settings={use.settings} onChange={(key, value) => { onChange((now) => withSetting(now, key, value)); }} />
    </>
  );
}
