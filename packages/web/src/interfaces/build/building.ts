import { createContext, useContext } from 'react';
import type { BaseDescription, Id, InterfaceSummary, PageConfig, PageSummary, TableDescription } from '@sharetable/shared';
import type { OpenPageDraft, OpenState } from './draft/OpenPageDraft.ts';
import type { BuildPlace, Section } from './draft/places.ts';
import { partAt, withPart } from './draft/used.ts';
import type { Part } from './draft/used.ts';

/** What everything inside of the builder knows. */
export interface Building {
  base: BaseDescription; inside: InterfaceSummary; interfaceId: Id<'interface'>; pageId: Id<'page'>; /** All pages of the interface. */ pages: readonly PageSummary[];
  open: OpenPageDraft; state: OpenState; config: PageConfig;
  /** The chosen item of a dashboard. null: the page itself. */ item: number | null; choose: (item: number | null) => void;
  isOpen: (section: Section) => boolean; setOpen: (section: Section, isOpen: boolean) => void;
  /** Shows the settings of this place and puts the focus there. */ goTo: (place: BuildPlace) => void; /** Where the focus has to go. */ wanted: Section | null; arrived: () => void;
}
export const BuildingContext = createContext<Building | null>(null);
export function useBuilding(): Building {
  const building = useContext(BuildingContext);
  if (!building) throw new Error('Only inside the builder of a page');
  return building;
}

/** The part whose settings are shown, with its table. `topic`: letters written one after the other are taken back together. */
export interface OpenPart<P extends Part = Part> { part: P; /** null: deleted, or out of sight. */ table: TableDescription | null; change: (make: (part: P) => object, label: string,
  topic?: string) => void }
export function usePart(): OpenPart | null {
  const { base, config, item, open } = useBuilding();
  const part = partAt(config, item);
  return part && {
    part, table: base.tables.find(({ id }) => id === part.source.tableId) ?? null,
    change: (make, label, topic) => { open.edit((now) => { const mine = partAt(now, item); return mine ? withPart(now, item, make(mine)) : now; }, label, topic && `${item ?? 'page'} ${topic}`); },
  };
}
/** Changes the settings of the page or of the chosen item that aren't about records. */
export function useChange(): (changes: object, label: string, topic?: string) => void {
  const { item, open } = useBuilding();
  return (changes, label, topic) => { open.edit((now) => withPart(now, item, changes), label, topic && `${item ?? 'page'} ${topic}`); };
}
