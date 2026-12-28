import { join } from 'node:path';
import { phrase } from '@sharetable/shared';
import type { ParcelFile } from '@sharetable/shared';
import type { AllowedHost } from '../../outgoing/destination.ts';
import type { Leftovers } from '../../data/moving/parcel/left.ts';
import type { Room } from '../files/place.ts';
import { WebClient } from '../web/client.ts';
import type { WebLimits, WebOptions } from '../web/client.ts';
import { WebProblem } from '../web/problem.ts';
import type { WebTrouble } from '../web/problem.ts';
import { MoveEnded } from '../../data/moving/progress.ts';
import { HOSTED, PER_SECOND } from './assumptions.ts';
import type { FileThere } from './cells.ts';

const AT_ONCE = 4;
/** One that doesn't answer is given up after this, and then it isn't asked for any other file. */
const LIMITS: Partial<WebLimits> = { patienceSeconds: 120 };
const WHY: Readonly<Record<WebTrouble, string>> = {
  refused: phrase('The file lies on a server that was not chosen, in your own network, or not behind https://'),
  certificate: phrase('The certificate of the server with this file is not valid'), unreachable: phrase('The server with this file does not answer'),
  broken: phrase('The file could not be fetched'), tooLarge: phrase('The file is larger than it should be'), status: phrase('The server does not hand out this file'),
};
interface FileOptions extends Pick<WebOptions, 'signal' | 'limits' | 'clock' | 'resolve' | 'ca'> {
  origin: URL; allowed: readonly AllowedHost[]; /** Other servers that the person has agreed to. */ hosts: readonly string[]; room: Room; left: Leftovers;
}

/** Hosts that may hand out files of this server without asking the person. */
export const ownFileHosts = (origin: URL): string[] => [origin.host, ...(origin.host === HOSTED.api ? [HOSTED.files] : [])];

/** Fetches files into the parcel, each of them once. The login never goes along. */
export class FileFetch {
  readonly #options: FileOptions;
  readonly #client: WebClient;
  readonly #known = new Map<string, Promise<Omit<ParcelFile, 'filename'> | string>>();
  readonly #silent = new Set<string>();
  #count = 0;
  constructor(options: FileOptions) {
    this.#options = options;
    const { origin, hosts, room: _room, left: _left, ...web } = options;
    this.#client = new WebClient({ ...web, hosts: [...ownFileHosts(origin), ...hosts], perSecond: PER_SECOND, limits: { ...LIMITS, ...web.limits } });
  }

  /** In the same order, without those that could not be fetched. */
  async fetch(files: readonly { where: string; file: FileThere }[]): Promise<(ParcelFile | null)[]> {
    const found = new Array<ParcelFile | null>(files.length).fill(null);
    let next = 0;
    const workers = await Promise.allSettled(Array.from({ length: Math.min(AT_ONCE, files.length) }, async () => {
      while (next < files.length) {
        const at = next;
        next += 1;
        const { where, file } = files[at]!;
        const known = this.#known.get(file.name) ?? this.#one(file);
        this.#known.set(file.name, known);
        const got = await known;
        if (typeof got === 'string') this.#options.left.add({ where, what: 'file', how: 'missing', why: got, original: file.filename });
        else found[at] = { ...got, filename: file.filename };
      }
    }));
    // Only once nobody writes into the folder any more, because then it is removed.
    for (const one of workers) if (one.status === 'rejected') throw one.reason;
    return found;
  }

  async #one({ url, size }: FileThere): Promise<Omit<ParcelFile, 'filename'> | string> {
    const { origin, room, signal } = this.#options;
    const address = URL.parse(url, origin);
    if (!address) return phrase('Its address can’t be read');
    if (this.#silent.has(address.host)) return WHY.unreachable;
    this.#count += 1;
    const path = `file${String(this.#count).padStart(16, '0')}`;
    const most = size ?? room.free;
    if (most > room.free) throw new MoveEnded('noSpace');
    try {
      const saved = await this.#client.save(address.href, join(room.path, 'parcel', 'files', path), most);
      room.take(saved.size);
      return { path, ...saved };
    } catch (error) {
      signal.throwIfAborted();
      if (!(error instanceof WebProblem)) throw error;
      if (error.kind === 'tooLarge' && size === null) throw new MoveEnded('noSpace');
      if (error.kind === 'unreachable') this.#silent.add(address.host);
      return WHY[error.kind];
    }
  }
}
