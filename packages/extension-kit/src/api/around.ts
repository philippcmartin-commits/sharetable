import { useSyncExternalStore } from 'react';
import type { FrameField, FramePerson, FrameSurroundings, FrameTable, SettingValue } from '@sharetable/shared';
import { onSurroundings, surroundings } from '../frame/port.ts';

type Change = 'create' | 'update' | 'delete';
const useSurroundings = (): FrameSurroundings => useSyncExternalStore(onSurroundings, surroundings);

/** Fails with a text for the author, because a key that isn't there is always a mistake in the code or in `extension.json`. */
export function tableNamed(key: string): FrameTable {
  const found = surroundings().tables.find((table) => table.key === key);
  if (!found) throw new Error(`extension.json names no table "${key}"`);
  return found;
}
export function fieldNamed(table: string, handle: string): FrameField {
  const found = tableNamed(table).fields.find((field) => field.handle === handle);
  if (!found) throw new Error(`"${table}" has no field "${handle}" here. Either extension.json does not name it, or nobody has chosen one for it.`);
  return found;
}
/** The name and the fields that were chosen for a key. */
export function useTable(key: string): FrameTable { useSurroundings(); return tableNamed(key); }
/** null: nobody has chosen one. */
export function useField(table: string, key: string): FrameField | null { return useTable(table).fields.find((field) => field.handle === key) ?? null; }
/** All that were chosen for a key with `many`. */
export function useFields(table: string, key: string): FrameField[] { return useTable(table).fields.filter((field) => field.handle === key || field.handle.startsWith(`${key}/`)); }
export function may(table: string, change: Change, field?: string): boolean {
  const { fields, may: allowed } = tableNamed(table);
  return allowed.includes(change) && (field === undefined || fields.some((one) => one.handle === field && one.editable));
}
export const useSettings = <T extends Record<string, SettingValue> = Record<string, SettingValue>>(): T => useSurroundings().settings as T;
export const usePerson = (): FramePerson => useSurroundings().person;
export const useTheme = (): 'light' | 'dark' => useSurroundings().theme;
