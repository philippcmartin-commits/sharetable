import type { Id, ParcelField } from '@sharetable/shared';
import type { FieldThere } from '../schema.ts';

/** What the value of a cell is there, and where it goes. */
export type Reads =
  /** Taken as it is, if it has this form. */ | { how: 'text' | 'number' | 'box' | 'day' | 'time' | 'files' }
  /** `ids`: options by their name. */ | { how: 'choices'; ids: ReadonlyMap<string, Id<'option'>>; many: boolean }
  | { how: 'people'; many: boolean }
  /** `prefersOne`: it takes one record if no cell has more. */ | { how: 'links'; prefersOne: boolean }
  /** Worked out here again. What was there is only for the comparison. */ | { how: 'result' }
  /** Whatever it is, as text. */ | { how: 'asText' }
  /** The number of the record. */ | { how: 'recordNumber' }
  /** Who made the record. */ | { how: 'madeBy' }
  /** About the record, or with `isWatched` about certain fields and then a cell. */ | { how: 'changedAt' | 'changedBy'; isWatched: boolean }
  /** The record has it already, or there is nothing to take. */ | { how: 'nothing' };

export interface PlannedField { there: FieldThere; field: ParcelField; reads: Reads }
