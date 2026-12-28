import { cutShort } from '@sharetable/shared';
import type { StoredRecord } from '@sharetable/shared';
import { nameOf } from '../../memory/names.ts';
import type { Reading } from '../../memory/stage.ts';

/** More of a name than anybody types to find something. */
const MOST = 2000;
export const cutName = (name: string): string => cutShort(name.trim(), MOST);
/** The name of a record here, as it is compared with those of the source. */
export const nameKey = (stage: Pick<Reading, 'schema' | 'context'>, record: StoredRecord): string => cutName(nameOf(stage, record));
