import { MANIFEST_FILE } from '@sharetable/shared';
import type { ExtensionFiles, ExtensionManifest, FieldType } from '@sharetable/shared';
import { FIELD_NAMES } from '../../../fields/fieldTypes.ts';

type Needs = ExtensionManifest['needs'];
type OneField = Needs['tables'][number]['fields'][number];
/** The list of the server comes with zod, which the browser must not load. */
const EVERY_TYPE = Object.keys(FIELD_NAMES) as FieldType[];
type Loose<T> = { [K in keyof T]?: T[K] };
/**
 * What a published version asks for, out of its own file. The server has checked it before it was published and fills in what was left out in the same way
 * (`extensionManifestSchema`), but here only the comparison needs it. null: it can't be read.
 */
export function savedNeeds(files: ExtensionFiles): Needs | null {
  try {
    const { needs } = JSON.parse(files.find(({ path }) => path === MANIFEST_FILE)?.text ?? '') as { needs?: Loose<Needs> };
    return {
      tables: (needs?.tables ?? []).map((table: Loose<Needs['tables'][number]>) => ({
        key: '', label: '', help: '', may: [], ...table, fields: (table.fields ?? []).map((field: Loose<OneField>) => ({ key: '', label: '', help: '', types: EVERY_TYPE, many: false, optional: false, ...field })),
      })),
      settings: needs?.settings ?? [],
    };
  } catch { return null; }
}
