import { fitsSetting, settingsFor, t } from '@sharetable/shared';
import type { ExtensionManifest, ExtensionUse } from '@sharetable/shared';
import { Select } from '../../parts/Select.tsx';
import { Labelled, TextField } from '../../parts/TextField.tsx';
import { Check, Setting } from '../../structure/settings/Setting.tsx';
import { WrittenInput } from '../../parts/WrittenInput.tsx';

type OneSetting = ExtensionManifest['needs']['settings'][number];
type Value = ExtensionUse['settings'][string];
/** The settings that the author of an extension thought of. */
export function SettingsOf({ manifest, settings, onChange }: { manifest: ExtensionManifest; settings: ExtensionUse['settings']; onChange: (key: string, value: Value) => void }) {
  const now = settingsFor(manifest, settings);
  return manifest.needs.settings.map((setting) => <One key={setting.key} setting={setting} value={now[setting.key] ?? ''} onChange={(value) => { if (fitsSetting(setting, value)) onChange(setting.key, value); }} />);
}
function One({ setting, value, onChange }: { setting: OneSetting; value: Value; onChange: (value: Value) => void }) {
  const { label } = setting;
  const hint = setting.help || undefined;
  switch (setting.type) {
    case 'checkbox': return <Check checked={value === true} hint={hint} onChange={onChange}>{label}</Check>;
    case 'choice': return <Setting label={label} hint={hint}><Select<string> label={label} value={String(value)} options={setting.choices.map((choice) => [choice.value, choice.label])} onChange={onChange} /></Setting>;
    case 'color': return <TextField type="color" label={label} hint={hint} value={String(value)} onChange={onChange} />;
    case 'text': return <TextField label={label} hint={hint} value={String(value)} maxLength={2000} onChange={onChange} />;
    case 'number': return <NumberSetting setting={setting} value={Number(value)} onChange={onChange} />;
  }
}
function NumberSetting({ setting, value, onChange }: { setting: Extract<OneSetting, { type: 'number' }>; value: number; onChange: (value: number) => void }) {
  const { min, max, help } = setting;
  const range = min !== undefined && max !== undefined ? t('From {min} to {max}.', { min, max }) : min !== undefined ? t('At least {min}.', { min }) : max !== undefined ? t('At most {max}.', { max }) : '';
  return (
    <Labelled label={setting.label} hint={[help, range].filter(Boolean).join(' ') || undefined}>
      {(ids) => <WrittenInput {...ids} type="number" step="any" min={min} max={max} value={String(value)} onWrite={(target) => { if (target.value !== '' && target.validity.valid) onChange(target.valueAsNumber); }} />}
    </Labelled>
  );
}
