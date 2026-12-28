import type { Id, Parcel, ParcelFile, Said } from '@sharetable/shared';
import { SaidError } from '../../../language/said.ts';

/** A parcel to read from, wherever it is kept. Nothing about its content is checked yet. */
export interface ParcelSource {
  /** A snapshot of this server, which may have more fields than a parcel from outside. */ isSnapshot?: boolean;
  /** `parcel.json` as text. Throws `BrokenParcel` if it isn't there or too long. */ describe(): Promise<string>;
  /** `records/<table>.jsonl`, some lines at a time. null: a line that is too long. A file that isn't there has no lines. */ lines(tableId: Id<'table'>): AsyncIterable<(string | null)[]>;
  /** null: there is no such file. */ file(one: ParcelFile): Promise<AsyncIterable<Uint8Array> | null>;
}
/** A parcel to write to. Everything is called once for each part, one after the other. */
export interface ParcelTarget {
  /** One table after the other. Each piece is some whole lines, without the last line break. */ records(tableId: Id<'table'>, pieces: AsyncIterable<string>): Promise<void>;
  /** `storageName`: in the folder for attachments. */ file(one: ParcelFile, storageName: string): Promise<void>;
  /** Last, because only now everything is counted. */ describe(parcel: Parcel): Promise<void>;
}

/** The parcel as a whole can't be read, so there is nothing to make a base of. */
export class BrokenParcel extends SaidError {
  constructor(said: Said) { super(said); this.name = 'BrokenParcel'; }
}
