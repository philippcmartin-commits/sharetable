import type { DependencyItem, DependencyKind, Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import type { BaseSchema } from '../memory/schema.ts';
import type { RecordStore } from '../records/store.ts';
import { seenBy } from '../structure/describe.ts';
import type { Builder } from '../structure/request.ts';

export type FieldId = Id<'field'>;
/** One thing that hangs together with a field. */
export interface Use {
  /** The field that was asked about. */ fieldId: FieldId; way: 'usedBy' | 'uses'; kind: DependencyKind;
  /** null: it is there, but this person may not be told, or not all of it. Then there is a second one with what they may know. */ item: DependencyItem | null;
  /** Only a name in quotes in a script. */ isGuess?: true;
}
/** Who asks, and the base they ask in. */
export interface Asking {
  db: Database; schema: BaseSchema; gate: Builder['gate']; may: Builder['may'];
  /** A field of this base that the person sees. */ seen: ReturnType<typeof seenBy>;
  schemaOf(baseId: Id<'base'>): BaseSchema | null;
}
/**
 * Every part of a base that can name fields has one function of this kind. It finds everything that names one of the wanted fields, also what the
 * person may not see, and says for each whether they may. Only fields that the person sees are asked about.
 */
export type Part = (asking: Asking, wanted: ReadonlySet<FieldId>) => Use[];

export const askingFor = (store: RecordStore, { gate, may }: Pick<Builder, 'gate' | 'may'>, schema: BaseSchema): Asking =>
  ({ db: store.db, schema, gate, may, seen: seenBy(gate, schema), schemaOf: (baseId) => (baseId === schema.id ? schema : store.memory.schema(baseId)) });

/** What of these stands in the text of some saved settings. An ID is long enough to be nothing else, so most settings never have to be read. */
export function namedInText(text: string | null, wanted: ReadonlySet<FieldId>): Set<FieldId> {
  const found = new Set<FieldId>();
  if (text === null) return found;
  for (let at = text.indexOf('fld'); at >= 0; at = text.indexOf('fld', at + 3)) {
    const id = text.slice(at, at + 17) as FieldId;
    if (wanted.has(id)) found.add(id);
  }
  return found;
}
