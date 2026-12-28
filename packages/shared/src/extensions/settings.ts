import type { ExtensionManifest, ExtensionSetting } from './manifest.ts';

export type SettingValue = string | number | boolean;

/** null: this can't be the value of this setting. */
function fitting(setting: ExtensionSetting, value: unknown): SettingValue | null {
  switch (setting.type) {
    case 'text': return typeof value === 'string' && value.length <= 2000 ? value : null;
    case 'number': return typeof value === 'number' && Number.isFinite(value) && value >= (setting.min ?? -Infinity) && value <= (setting.max ?? Infinity) ? value : null;
    case 'checkbox': return typeof value === 'boolean' ? value : null;
    case 'choice': return setting.choices.some((choice) => choice.value === value) ? value as string : null;
    case 'color': return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : null;
  }
}
export const fitsSetting = (setting: ExtensionSetting, value: unknown): boolean => fitting(setting, value) !== null;
/** Exactly the settings that the author named. What is missing or doesn't fit (any more) gets its default, and everything else is left out. */
export function settingsFor(manifest: ExtensionManifest, stored: Readonly<Record<string, unknown>>): Record<string, SettingValue> {
  return Object.fromEntries(manifest.needs.settings.map((setting) => {
    const own = Object.hasOwn(stored, setting.key) ? fitting(setting, stored[setting.key]) : null;
    return [setting.key, own ?? (setting.type === 'choice' ? setting.default ?? setting.choices[0]?.value ?? '' : setting.default)];
  }));
}
