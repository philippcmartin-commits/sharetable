import { createContext, useContext, useEffect } from 'react';
import type { RefObject } from 'react';
import type { Id } from '@toastable/shared';
import { partAt } from '../draft/used.ts';
import { useBuilding } from '../building.ts';

/** The element that says which keys move a field. */
export const KEYS_ID = 'arranging-fields';
/** `item`: on a dashboard, whose record it is. `isAbout`: the settings begin with the conditions, because somebody asked for these. */
export interface ChosenField { item: number | null; fieldId: Id<'field'>; isAbout?: 'conditions' }
type Opener = (item: number | null, recordId: Id<'record'>) => void;
interface Choosing {
  chosen: ChosenField | null; choose: (field: ChosenField | null) => void;
  /** For screen readers, also when it is the same as before. */ say: (text: string) => void;
  /** Opens a record on the page in the middle. */ opener: RefObject<Opener | null>;
}
export const ChoosingContext = createContext<Choosing>({ chosen: null, choose: () => {}, say: () => {}, opener: { current: null } });
/** The field of an open record that somebody has chosen. null once it isn't on the page any more, or something else is chosen. */
export function useChosenField(): Choosing {
  const { config, item } = useBuilding();
  const { chosen, ...rest } = useContext(ChoosingContext);
  const isThere = chosen?.item === item && partAt(config, item)?.source.fields.some(({ fieldId, shown }) => shown && fieldId === chosen.fieldId) === true;
  return { chosen: isThere ? chosen : null, ...rest };
}
/** For the page in the middle: how the settings open a record on it. */
export function useOpener(open: Opener): void {
  const { opener } = useContext(ChoosingContext);
  useEffect(() => { opener.current = open; });
}

/** A record that is to be open on another page of the interface as soon as that is built. */
let wanted: { pageId: Id<'page'>; recordId: Id<'record'> } | null = null;
export const openThere = (pageId: Id<'page'>, recordId: Id<'record'>): void => { wanted = { pageId, recordId }; };
export const wantedOn = (pageId: Id<'page'>): Id<'record'> | null => (wanted?.pageId === pageId ? wanted.recordId : null);
export const forgetWanted = (): void => { wanted = null; };
