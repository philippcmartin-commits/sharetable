import { IMPORT_LIMITS, parcelSchema, phrase, saidIn } from '@sharetable/shared';
import type { ParcelFileView } from '@sharetable/shared';
import { readJson } from '../../data/moving/parcel/json.ts';
import { BrokenParcel } from '../../data/moving/parcel/source.ts';
import { asValue } from '../../language/said.ts';
import { descriptionIn, openParcel } from '../zip/parcel.ts';
import type { ZippedParcel } from '../zip/parcel.ts';

/** What a parcel says about itself, before anything of it is unpacked. */
export async function lookAtParcel(path: string): Promise<{ parcel: ZippedParcel; view: Omit<ParcelFileView, 'file' | 'filename' | 'size'> }> {
  const parcel = await openParcel(path);
  const json = readJson(await descriptionIn(parcel));
  if (!json) throw new BrokenParcel(phrase('The file parcel.json is not JSON'));
  const checked = parcelSchema.safeParse(json.value);
  if (!checked.success) {
    const [issue] = checked.error.issues;
    throw new BrokenParcel(phrase('The file parcel.json is not right at “{place}”: {problem}', { place: issue?.path.join('.') ?? '', problem: issue ? asValue(saidIn(issue)) : '' }));
  }
  const { base, from, tables, people, automations, interfaces, left } = checked.data;
  const sum = (count: (table: (typeof tables)[number]) => number): number => tables.reduce((all, table) => all + count(table), 0);
  return {
    parcel,
    view: {
      kind: 'parcel', name: base.name, from: { program: from.program, readAt: from.readAt },
      counts: {
        tables: tables.length, fields: sum(({ fields }) => fields.length), views: sum(({ views }) => views.length), records: sum(({ records }) => records), people: people.length,
        files: [...parcel.parts.keys()].filter((name) => name.startsWith('files/')).length, automations: automations.length, interfaces: interfaces.length,
        pages: interfaces.reduce((all, { pages }) => all + pages.length, 0),
      },
      tables: tables.map(({ name, fields, views, records }) => ({ name, fields: fields.length, views: views.length, records })),
      left: left.slice(0, IMPORT_LIMITS.left).map(({ original: _, ...one }) => one), leftCount: left.length,
    },
  };
}
