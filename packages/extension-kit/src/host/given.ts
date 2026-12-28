import type { CellLook, Change, ExtensionManifest, FieldType, FramePerson, FramePicture, FrameQuery, Operator, ReadAttachment, ReadCell, SelectOption } from '@sharetable/shared';
import type { Cover, PageDocument, PageElement } from './keyboard.ts';

/** A field that somebody has chosen. Only what is named here gets into the frame, whatever else the object has. */
export interface ChosenField { id: string; name: string; type: FieldType; look: CellLook; options?: readonly SelectOption[]; editable: boolean }
/** `fields`: for each key of the manifest the chosen fields, one or several. */
interface ChosenTable { name: string; fields: Readonly<Record<string, readonly ChosenField[]>>; may: readonly Change[] }
export interface Surroundings {
  /** By key of the manifest. A key that is missing stands for an empty table. */ tables: Readonly<Record<string, ChosenTable>>;
  /** As they were saved for this place. What doesn't fit the manifest gets its default. */ settings: Readonly<Record<string, unknown>>;
  person: FramePerson; theme: 'light' | 'dark'; timeZone: string;
}

/** With IDs of fields instead of handles. */
export interface HostCondition { fieldId: string; operator: Operator; value?: unknown }
export interface HostGroup { match: 'all' | 'any'; items: (HostCondition | HostGroup)[] }
export interface HostQuery { filter: HostGroup | null; sort: { fieldId: string; direction: 'asc' | 'desc' }[]; search: string; limit: FrameQuery['limit'] }
export interface HostRecord { id: string; fields: Readonly<Record<string, ReadCell>> }
type HostNews = { records: readonly HostRecord[]; hasMore: boolean; total: number | null } | { trouble: string };
/** A file that the frame was told of, with its address, which only the app knows. */
export interface HostFile { record: string; fieldId: string; file: ReadAttachment; /** Everything in this cell. */ all: readonly ReadAttachment[] }

/** What the frame can cause. `table`: a key of the manifest. Failing with an `Error` tells the extension its message, so it must not hold a value or a name that this person can't see. */
export interface AppSide {
  /** Calls `news` with everything in the list, and again each time something in it changes, until the function that it gave back is called. */
  watch(table: string, query: HostQuery, news: (news: HostNews) => void): () => void;
  /** Gives the IDs of the new records. */ create(table: string, records: Record<string, unknown>[]): Promise<string[]>;
  update(table: string, records: { id: string; fields: Record<string, unknown> }[]): Promise<void>;
  remove(table: string, ids: string[]): Promise<void>;
  open(table: string, record: string): void;
  /** Shows it in a window of the app. */ openFile(table: string, file: HostFile): void;
  /** Draws a small picture of it. null: it has none. */ picture(table: string, file: HostFile): Promise<FramePicture | null>;
  /** An error in the code, for whoever can change it. The text comes from the extension. */ trouble(trouble: { text: string; file: string | null; line: number | null }): void;
  /** It has drawn something for the first time. */ shown(): void;
  /** It hangs (true) or answers again. Only where the browser keeps it in a process of its own; otherwise everything hangs. */ hangs(isHanging: boolean): void;
  /** It broke a rule and is gone. Not called after `end()`. */ ended(why: EndReason): void;
}
/** `unknownMessage`: it said something that our code never says. `tooMuch`: too many or too large messages. `left`: it led itself to another page. `keyboard`: it took the keyboard while somebody was writing in the app. */
export type EndReason = 'unknownMessage' | 'tooMuch' | 'left' | 'keyboard';

/** As much of an element as is needed, so that tests need no browser. */
interface FrameElement extends PageElement {
  setAttribute(name: string, value: string): void;
  addEventListener(type: 'load', heard: () => void): void;
  remove(): void;
  readonly contentWindow: { postMessage(message: unknown, target: string, transfer: MessagePort[]): void } | null;
}
export interface Place {
  readonly ownerDocument: PageDocument & { createElement(name: 'iframe'): FrameElement; createElement(name: 'div'): Cover };
  /** It has to be positioned, because something lies over the frame. */ append(...elements: (FrameElement | Cover)[]): void;
}
export interface Opening {
  /** Where the page of the frame is (`framePage` of the server). */ address: string;
  /** The name of the extension, read out for the frame. */ title: string;
  code: string; css: string; manifest: ExtensionManifest; now: Surroundings;
  /** How often the frame is asked whether it is still there. For tests. */ pulseMs?: number;
}
