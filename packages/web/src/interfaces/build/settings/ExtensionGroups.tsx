import { t } from '@sharetable/shared';
import type { ExtensionUse, Id, PageConfig } from '@sharetable/shared';
import { manifestFor, withSetting, withSource } from '../../../extensions/choosing/chosen.ts';
import type { Source } from '../../../extensions/choosing/chosen.ts';
import { SettingsOf } from '../../../extensions/choosing/SettingsOf.tsx';
import { SourceBox } from '../../../extensions/choosing/SourceBox.tsx';
import { useVersions } from '../../../extensions/choosing/usable.ts';
import { WhichExtension } from '../../../extensions/choosing/WhichExtension.tsx';
import { Check } from '../../../structure/settings/Setting.tsx';
import { useBuilding } from '../building.ts';
import { Group } from './Group.tsx';
import { OpenedOn } from './OpenGroup.tsx';
import styles from './Settings.module.css';

type ExtensionPage = Extract<PageConfig, { type: 'extension' }>;
const useOf = ({ extensionId, version, sources, settings }: ExtensionPage): ExtensionUse => ({ extensionId, version, sources, settings });

/** The settings of a page that an extension draws: which one, what it gets, and what its author lets one set. */
export function ExtensionGroups({ config }: { config: ExtensionPage }) {
  const { base, open } = useBuilding();
  const use = useOf(config);
  const { of: versions, isLoading } = useVersions(base.id, config.extensionId);
  const manifest = manifestFor(use, versions?.versions ?? []);
  const change = (make: (now: ExtensionUse) => ExtensionUse, label: string, topic?: string): void => {
    open.edit((now) => (now.type === 'extension' ? { ...now, ...make(useOf(now)) } : now), label, topic && `extension ${topic}`); // no text
  };
  const changeSource = (key: string) => (make: (now: Source) => Source, label: string, topic?: string): void => {
    change((now) => { const one = now.sources.find((source) => source.key === key); return one ? withSource(now, key, make(one)) : now; }, label, topic && `${key} ${topic}`);
  };
  const tables = manifest?.needs.tables ?? [];
  const settings = manifest?.needs.settings ?? [];
  return (
    <>
      <Group id="extension" title={t('Extension')} brief={versions ? config.version === 'newest' ? t('{name}, always the newest', { name: versions.name })
        : t('{name}, version {version}', { name: versions.name, version: config.version }) : t('None|extension')}>
        <WhichExtension base={base} use={use} versions={versions} isLoading={isLoading} onChange={change} />
        <p className={styles['soft']}>{t('The extension sees the records and fields that you choose below, and nothing else. It can\'t reach the internet. Only use extensions of people whom you trust with what you choose.')}</p>
      </Group>
      {tables.length > 0 && (
        <Group id="tables" title={t('Tables and fields')} brief={tables.map(({ label }) => label).join(', ')}>
          {tables.map((need) => {
            const chosen = use.sources.find(({ key }) => key === need.key);
            const table = base.tables.find(({ id }) => id === chosen?.source.tableId);
            const allow = (changes: Partial<Source['source']>, label: string): void => { changeSource(need.key)((now) => ({ ...now, source: { ...now.source, ...changes } }), label); };
            return (
              <SourceBox key={need.key} base={base} need={need} chosen={chosen} onTable={(next) => { change((now) => withSource(now, need.key, next), t('another table')); }} onChange={changeSource(need.key)}>
                {chosen && table && (
                  <>
                    <Check checked={chosen.source.allowComments} onChange={(allowComments) => { allow({ allowComments }, t('the change of what readers may do')); }}
                      hint={t('In a record that the extension opens. The extension never sees comments.')}>{t('Read and write comments')}</Check>
                    <OpenedOn table={table} source={chosen.source} onChange={(detailPageId: Id<'page'> | null) => { allow({ detailPageId }, t('the change of what opens')); }} />
                  </>
                )}
              </SourceBox>
            );
          })}
          <p className={styles['soft']}>{t('These are the real records. If the extension changes one here, it changes for everybody.')}</p>
        </Group>
      )}
      {manifest && settings.length > 0 && (
        <Group id="options" title={t('Settings of the extension')} brief={String(settings.length)}>
          <SettingsOf manifest={manifest} settings={use.settings} onChange={(key, value) => { change((now) => withSetting(now, key, value), t('the change of a setting'), `setting ${key}` /* no text */); }} />
        </Group>
      )}
    </>
  );
}
