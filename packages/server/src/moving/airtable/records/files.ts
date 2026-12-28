import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { phrase } from '@sharetable/shared';
import type { ParcelFile } from '@sharetable/shared';
import { MoveEnded } from '../../../data/moving/progress.ts';
import type { WebClient } from '../../web/client.ts';
import { WebProblem } from '../../web/problem.ts';
import type { Room } from '../../files/place.ts';
import type { FileThere } from './cells.ts';

type Saved = Omit<ParcelFile, 'filename'>;
interface FileWanted { file: FileThere; /** Asks for the address once more, because each is only good for some hours. */ again(): Promise<string | null>; lose(why: string): void }

/** Fetches files into the parcel. Each one once, however often it is named and however often its table is read again. */
export class Files {
  readonly #web: WebClient;
  readonly #folder: Room;
  /** With the reason of one that couldn't be had: every cell that has it says so, also when its table is read again. */
  readonly #known = new Map<string, Promise<Saved | { why: string }>>();
  constructor(web: WebClient, folder: Room) { this.#web = web; this.#folder = folder; }

  /** null: it couldn't be had, and `lose` was told why. */
  async fetch(wanted: FileWanted): Promise<ParcelFile | null> {
    const { id, filename } = wanted.file;
    let work = this.#known.get(id);
    if (!work) {
      this.#known.set(id, work = this.#save(wanted));
      // Asked for again when the table is read once more.
      work.catch(() => { this.#known.delete(id); });
    }
    const saved = await work;
    if (!('why' in saved)) return { ...saved, filename };
    wanted.lose(saved.why);
    return null;
  }

  async #save({ file: { id, address, size: said }, again }: FileWanted): Promise<Saved | { why: string }> {
    const path = createHash('sha256').update(id).digest('hex');
    const to = join(this.#folder.path, 'files', path);
    // Reserved before, because several come at the same time.
    let taken = Math.max(0, Math.trunc(said));
    this.#folder.take(taken);
    try {
      let from: string | null = address;
      for (let tries = 0; from !== null && tries < 2; tries += 1) {
        try {
          const most = taken + this.#folder.free;
          const { size, sha256 } = await this.#web.save(from, to, most);
          if (size > taken) this.#folder.take(size - taken); else this.#folder.give(taken - size);
          taken = size;
          return { path, size, sha256 };
        } catch (error) {
          if (!(error instanceof WebProblem)) throw error;
          if (error.kind === 'tooLarge') throw new MoveEnded('noSpace');
          if (error.kind === 'unreachable') throw new MoveEnded('unreachable');
          if (error.kind !== 'status') return this.#lost(taken, error.kind === 'refused' ? phrase('Its address leads to another place than the files of Airtable, so it was not fetched') : phrase('It could not be read to its end'));
          from = tries === 0 ? await again() : null;
        }
      }
      return this.#lost(taken, phrase('Airtable does not hand it out'));
    } catch (error) { this.#folder.give(taken); throw error; }
  }
  #lost(taken: number, why: string): { why: string } { this.#folder.give(taken); return { why }; }
}
