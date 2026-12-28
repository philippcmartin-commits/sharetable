import type { MoveProblem } from '@sharetable/shared';
import type { Leftovers } from '../../data/moving/parcel/left.ts';
import { WebClient } from '../web/client.ts';
import type { WebOptions } from '../web/client.ts';
import { WebProblem } from '../web/problem.ts';
import { at, listAt, numberAt, textAt } from './loose.ts';
import { countedIn, tablesIn } from './schema.ts';
import type { TableThere } from './schema.ts';
import type { Token } from './token.ts';

/** Where Airtable is. Tests have one of their own. */
export interface Addresses { api: string; mcp: string; web: Pick<WebOptions, 'hosts' | 'allowed' | 'clock' | 'resolve' | 'limits'>; /** Which of the hosts get the token. */ loginHosts: readonly string[] }
export const AIRTABLE: Addresses = {
  api: 'https://api.airtable.com/v0', mcp: 'https://mcp.airtable.com/mcp', loginHosts: ['api.airtable.com', 'mcp.airtable.com'],
  // Files come from the third one, with an address that is a key itself.
  web: { hosts: ['api.airtable.com', 'mcp.airtable.com', '*.airtableusercontent.com'] },
};
/** Airtable takes 5 and then refuses everything for half a minute. */
export const REQUESTS_PER_SECOND = 4;
export const RECORDS_PER_PAGE = 100;

/** `refused`: the token is wrong, or has no right to this. `gone`: there is no such thing, or the token has no right to it. `broken`: an answer that makes no sense. `expired`: the list has to be read
 * from its beginning. */
type Trouble = 'refused' | 'gone' | 'unreachable' | 'broken' | 'tooLarge' | 'expired';
const PROBLEMS = { refused: 'refused', gone: 'gone', unreachable: 'unreachable', expired: 'unreachable', broken: 'broken', tooLarge: 'broken' } as const satisfies Record<Trouble, MoveProblem>;
export class AirtableTrouble extends Error {
  readonly kind: Trouble;
  constructor(kind: Trouble) { super(`Airtable: ${kind}`); this.name = 'AirtableTrouble'; this.kind = kind; } // no text
  /** For the person who waits. */ get problem(): MoveProblem { return PROBLEMS[this.kind]; }
}
export const troubleIn = (error: unknown): unknown => (error instanceof WebProblem ? new AirtableTrouble(error.kind === 'broken' || error.kind === 'tooLarge' ? error.kind : 'unreachable') : error);

export interface BaseThere { id: string; name: string }
export interface RecordThere { id: string; createdTime: string | undefined; fields: unknown; /** null: it doesn't say. */ comments: number | null }
interface Rights { records: boolean | null; comments: boolean | null }
const MOST_PAGES = 100_000;

/** Reads what the Web API gives. Every request is a GET. */
export class AirtableApi {
  readonly web: WebClient;
  readonly #addresses: Addresses;
  readonly #patience: { patienceSeconds?: number };
  /** `patienceSeconds`: for somebody who waits in front of the screen. */
  constructor({ token, signal, addresses, patienceSeconds }: { token: Token; signal: AbortSignal; addresses: Addresses; patienceSeconds?: number }) {
    this.#addresses = addresses;
    this.#patience = patienceSeconds === undefined ? {} : { patienceSeconds };
    this.web = new WebClient({ ...addresses.web, login: { hosts: addresses.loginHosts, headers: () => token.headers() }, perSecond: REQUESTS_PER_SECOND, signal });
  }

  async #get(path: readonly string[], query: readonly (readonly [string, string])[] = []): Promise<unknown> {
    const address = `${this.#addresses.api}/${path.map(encodeURIComponent).join('/')}${query.length > 0 ? `?${new URLSearchParams(query.map(([key, value]) => [key, value])).toString()}` : ''}`;
    let answer;
    try { answer = await this.web.json(address, this.#patience); } catch (error) { throw troubleIn(error); }
    const { status, value } = answer;
    if (status === 200) return value;
    if (status === 401 || status === 403) throw new AirtableTrouble('refused');
    if (status === 404) throw new AirtableTrouble('gone');
    throw new AirtableTrouble(status === 422 && /ITERATOR/.test(textAt(value, 'error', 'type') ?? textAt(value, 'error') ?? '') ? 'expired' : 'broken');
  }
  /** All parts of a list that comes in pages. */
  async *#pages(path: readonly string[], key: string, query: readonly (readonly [string, string])[] = []): AsyncGenerator<readonly unknown[]> {
    let offset: string | undefined;
    for (let pages = 0; pages < MOST_PAGES; pages += 1) {
      const answer = await this.#get(path, offset === undefined ? query : [...query, ['offset', offset]]);
      if (!Array.isArray(at(answer, key))) throw new AirtableTrouble('broken');
      yield listAt(answer, key);
      const next = textAt(answer, 'offset');
      if (next === undefined) return;
      // The same page again and again would never end.
      if (next === offset) throw new AirtableTrouble('broken');
      offset = next;
    }
    throw new AirtableTrouble('broken');
  }

  /** What the token may do, as far as Airtable says. Also the check whether it is one at all. */
  async rights(): Promise<Rights> {
    const scopes = at(await this.#get(['meta', 'whoami']), 'scopes');
    return Array.isArray(scopes) ? { records: scopes.includes('data.records:read'), comments: scopes.includes('data.recordComments:read') } : { records: null, comments: null };
  }
  async bases(): Promise<BaseThere[]> {
    const bases: BaseThere[] = [];
    for await (const page of this.#pages(['meta', 'bases'], 'bases')) for (const one of page) {
      const [id, name] = [textAt(one, 'id'), textAt(one, 'name')];
      if (id !== undefined && /^app[A-Za-z0-9]{14}$/.test(id) && name !== undefined) bases.push({ id, name });
    }
    return bases;
  }
  async tables(baseId: string, left: Leftovers): Promise<{ tables: TableThere[]; counted: ReturnType<typeof countedIn> }> {
    const answer = await this.#get(['meta', 'bases', baseId, 'tables'], [['include', 'visibleFieldIds']]);
    const tables = tablesIn(answer, left);
    if (!tables) throw new AirtableTrouble('broken');
    return { tables, counted: countedIn(answer) };
  }
  /** `lost`: parts of a page that are no records. */
  async *records(baseId: string, tableId: string, pageSize: number, lost: (one: unknown) => void): AsyncGenerator<RecordThere[]> {
    const query = [['pageSize', String(pageSize)], ['returnFieldsByFieldId', 'true'], ['recordMetadata[]', 'commentCount']] as const;
    for await (const page of this.#pages([baseId, tableId], 'records', query)) yield page.flatMap((one) => { const record = recordIn(one); if (!record) lost(one); return record ?? []; });
  }
  async record(baseId: string, tableId: string, recordId: string): Promise<RecordThere | null> { return recordIn(await this.#get([baseId, tableId, recordId], [['returnFieldsByFieldId', 'true']])); }
  async comments(baseId: string, tableId: string, recordId: string): Promise<unknown[]> {
    const all: unknown[] = [];
    for await (const page of this.#pages([baseId, tableId, recordId, 'comments'], 'comments', [['pageSize', '100']])) all.push(...page);
    return all;
  }
}
function recordIn(one: unknown): RecordThere | null {
  const id = textAt(one, 'id');
  return id === undefined ? null : { id, createdTime: textAt(one, 'createdTime'), fields: at(one, 'fields'), comments: numberAt(one, 'commentCount') ?? null };
}
