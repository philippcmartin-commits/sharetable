import { createContext, useContext } from 'react';
import type { BaseDescription, Id, InterfaceSummary, PageConfig, PageSummary, TableDescription } from '@toastable/shared';
import type { OpenPageDraft, OpenState } from './draft/OpenPageDraft.ts';
import type { BuildPlace, Section } from './draft/places.ts';
import { again, itemsIn } from './draft/again.ts';
import { partAt, withPart } from './draft/used.ts';
import type { Part } from './draft/used.ts';

/** What everything inside of the builder knows. */
export interface Building {
  base: BaseDescription; inside: InterfaceSummary; interfaceId: Id<'interface'>; pageId: Id<'page'>; /** All pages of the interface. */ pages: readonly PageSummary[];
  open: OpenPageDraft; state: OpenState; config: PageConfig;
  /** The chosen item of a dashboard. null: the page itself. */ item: number | null; choose: (item: number | null) => void;
  /** Where in the draft something stands that is drawn on the page. undefined: nowhere any more. */ inDraft: (item: number | null) => number | null | undefined;
  isOpen: (section: Section) => boolean; setOpen: (section: Section, isOpen: boolean) => void;
  /** Shows the settings of this place and puts the focus there. */ goTo: (place: BuildPlace) => void; /** Where the focus has to go. */ wanted: Section | null; arrived: () => void;
  /** They are beside the page. Over it they would cover what somebody has just chosen. */ hasRoom: boolean; openSettings: () => void;
}
export const BuildingContext = createContext<Building | null>(null);
export function useBuilding(): Building {
  const building = useContext(BuildingContext);
  if (!building) throw new Error('Only inside the builder of a page');
  return building;
}

/** The draft with changes at the place that was `item` when `config` was on the screen. If that is gone, nothing is changed. */
export function editAt(open: OpenPageDraft, config: PageConfig, item: number | null, make: (now: PageConfig, item: number | null) => PageConfig, label: string, topic?: string): void {
  open.edit((now) => {
    const at = item === null ? null : again(open.state.get().history, { items: itemsIn(config), index: item });
    return item !== null && at === null ? now : make(now, at);
  }, label, topic && `${item ?? 'page'} ${topic}` /* no text */);
}
/** Where the keyboard goes on when what had the focus is gone: the heading of the settings, or the button that opens them. */
export function focusSettings(): void {
  requestAnimationFrame(() => { (document.getElementById(SETTINGS_TITLE) ?? document.getElementById('page-settings'))?.focus(); });
}
export const SETTINGS_TITLE = 'page-settings-title';

/** The part whose settings are shown, with its table. `topic`: letters written one after the other are taken back together. */
export interface OpenPart<P extends Part = Part> { part: P; /** null: deleted, or out of sight. */ table: TableDescription | null; change: (make: (part: P) => object, label: string,
  topic?: string) => void }
export function usePart(): OpenPart | null {
  return usePartAt(useBuilding().item);
}
export function usePartAt(item: number | null): OpenPart | null {
  const { base, config, open } = useBuilding();
  const part = partAt(config, item);
  return part && {
    part, table: base.tables.find(({ id }) => id === part.source.tableId) ?? null,
    change: (make, label, topic) => { editAt(open, config, item, (now, at) => { const mine = partAt(now, at); return mine ? withPart(now, at, make(mine)) : now; }, label, topic); },
  };
}
/** Changes the settings of the page or of the chosen item that aren't about records. */
export function useChange(): (changes: object, label: string, topic?: string) => void {
  const { item, open, config } = useBuilding();
  return (changes, label, topic) => { editAt(open, config, item, (now, at) => withPart(now, at, changes), label, topic); };
}
