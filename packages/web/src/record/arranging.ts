import { createContext } from 'react';
import type { ComponentType, ReactNode } from 'react';
import type { BaseDescription, FieldDescription } from '@toastable/shared';

export interface ArrangedProps {
  /** Its ID says through which page the record comes, see `api/door.ts`. */ base: BaseDescription;
  rows: readonly (readonly FieldDescription[])[]; /** By a condition, for this record. Readers don't get these. */ hidden: ReadonlySet<string>;
  draw: (field: FieldDescription) => ReactNode;
}
/** Around a page that is being built: what draws the fields of an open record so that they can be moved and chosen. The builder brings it along, because readers don't load it. */
export interface RecordArranging { Fields: ComponentType<ArrangedProps>; /** A record is open. What comes back is for when it is closed. */ opened: () => () => void }
export const ArrangingContext = createContext<RecordArranging | null>(null);
