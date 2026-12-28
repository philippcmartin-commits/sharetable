import { phrase, t } from '@sharetable/shared';
import type { AllowedHost } from '../../outgoing/destination.ts';
import { addressIn } from '../../outgoing/destination.ts';
import { WebClient } from '../web/client.ts';
import type { WebAnswer, WebAsk, WebOptions } from '../web/client.ts';
import {
  HOSTED, NO_SUCH_PAGE, PAGE, PATHS, PER_SECOND, RENEW_AFTER_MS, SIGN_IN_REFUSALS, allTablesShape, applicationsShape, bySession, byToken, fieldsShape, pageShape, refusalShape, secondFactorShape, sessionShape,
  viewFieldsShape, viewsShape, workspacesShape,
} from './assumptions.ts';
import type { BaserowField, BaserowRow, BaserowView, ViewFields } from './assumptions.ts';
import { fits } from './shapes.ts';
import type { Shape } from './shapes.ts';
import { BaserowProblem } from './problem.ts';

/** Kept in memory while somebody looks or imports, and nowhere else. */
type BaserowLogin = { kind: 'token'; token: string } | { kind: 'password'; email: string; password: string };
interface BaserowTable { id: number; name: string }
export interface BaserowDatabase { id: number; name: string; /** null: a database token doesn't say. */ workspace: { id: number; name: string } | null; tables: BaserowTable[] }
export interface BaserowPerson { id: number; name: string; email: string | null }
export interface ServerOptions extends Pick<WebOptions, 'signal' | 'limits' | 'clock' | 'resolve' | 'ca'> { address: string; login: BaserowLogin; allowed: readonly AllowedHost[] }

/** Without a path, because people copy the address of whatever page they have open. */
export function originOf(address: string): URL {
  let url: URL;
  const written = address.trim();
  try { url = addressIn(/^[a-z]+:\/\//i.test(written) ? written : `https://${written}`, 'https://nowhere.invalid'); } catch {
    throw new BaserowProblem('address', phrase('This is not the address of a server. It has to look like https://baserow.example.com'));
  }
  return new URL((HOSTED.app as readonly string[]).includes(url.host) ? `https://${HOSTED.api}` : url.origin);
}

/** What one Baserow server lets this person read. */
export class BaserowServer {
  readonly origin: URL;
  readonly kind: BaserowLogin['kind'];
  readonly #client: WebClient;
  readonly #now: () => number;
  /** The password goes as soon as there is a session. */ #login: BaserowLogin | null;
  #session: { access: string; refresh: string; at: number } | null = null;
  constructor({ address, login, allowed, ...rest }: ServerOptions) {
    this.origin = originOf(address);
    this.kind = login.kind;
    this.#login = login;
    this.#now = rest.clock ? () => rest.clock!.now() : Date.now;
    this.#client = new WebClient({ ...rest, allowed, hosts: [this.origin.host], perSecond: PER_SECOND, login: { hosts: [this.origin.host], headers: () => this.#headers() } });
  }
  #headers(): Record<string, string> {
    if (this.#login?.kind === 'token') return { authorization: byToken(this.#login.token) };
    return this.#session ? { authorization: bySession(this.#session.access) } : {};
  }

  /** Everything that can be chosen. */
  async databases(): Promise<{ databases: BaserowDatabase[]; people: Map<number, BaserowPerson[]> }> {
    const people = new Map<number, BaserowPerson[]>();
    if (this.kind === 'token') {
      const found = new Map<number, BaserowDatabase>();
      for (const { id, name, database_id: database } of byOrder(await this.#read(PATHS.allTables, allTablesShape))) {
        const known = found.get(database) ?? { id: database, name: t('Database {number}', { number: String(database) }), workspace: null, tables: [] };
        known.tables.push({ id, name });
        found.set(database, known);
      }
      return { databases: [...found.values()], people };
    }
    const workspaces = await this.#read(PATHS.workspaces, workspacesShape);
    for (const { id, users } of workspaces) people.set(id, (users ?? []).map(({ user_id: user, name, email }) => ({ id: user, name, email })));
    const names = new Map(workspaces.map(({ id, name }) => [id, name]));
    const applications = await this.#read(PATHS.applications, applicationsShape);
    return {
      people, databases: applications.filter(({ type }) => type === 'database').map(({ id, name, workspace, tables }) => ({
        id, name, workspace: workspace && { id: workspace.id, name: names.get(workspace.id) ?? '' }, tables: byOrder(tables ?? []).map((table) => ({ id: table.id, name: table.name })),
      })),
    };
  }
  /** The primary one first, the others as they stand in the table. */
  async fields(table: number): Promise<BaserowField[]> {
    const fields = byOrder(await this.#read(PATHS.fields(table), fieldsShape));
    return [...fields.filter(({ primary }) => primary), ...fields.filter(({ primary }) => !primary)];
  }
  /** Only for people who have signed in. */
  views(table: number): Promise<BaserowView[]> { return this.#read(PATHS.views(table), viewsShape); }
  async viewFields(view: number): Promise<ViewFields> { return (await this.#read(PATHS.viewFields(view), viewFieldsShape)).field_options; }

  async count(table: number): Promise<number> { return (await this.#read(PATHS.rows(table, { size: '1', page: '1' }), pageShape)).count; }
  /** One page after the other. `without`: fields that are never asked for. */
  async *rows(table: number, without: readonly number[]): AsyncGenerator<{ rows: BaserowRow[]; count: number }> {
    for (let page = 1; ; page += 1) {
      const query = { size: String(PAGE), page: String(page), ...(without.length > 0 ? { exclude: without.map((id) => `field_${id}`).join(',') } : {}) };
      const answer = await this.#ask(PATHS.rows(table, query));
      if (page > 1 && (NO_SUCH_PAGE as readonly number[]).includes(answer.status)) return;
      const { results, count, next } = this.#valid(answer, pageShape);
      yield { rows: results, count };
      if (next === null || results.length === 0) return;
    }
  }

  async #read<T>(path: string, shape: Shape<T>): Promise<T> { return this.#valid(await this.#ask(path), shape); }
  #valid<T>({ status, value }: WebAnswer, shape: Shape<T>): T {
    if (status === 401 || status === 403) throw new BaserowProblem('refused', this.kind === 'token' ? phrase('Baserow does not take this token, or it may not read everything here') : phrase('This account may not read everything here'));
    if (status === 404) throw new BaserowProblem('gone', phrase('Baserow does not have this, or is not at this address'));
    if (status >= 300 && status < 400) throw new BaserowProblem('address', phrase('This address leads to another one. Enter the one that it leads to'));
    if (status >= 400) throw new BaserowProblem('refused', phrase('Baserow refused this ({status})', { status: String(status) }));
    const read = fits(shape, value);
    if (read === undefined) throw new BaserowProblem('broken', phrase('This server does not answer like Baserow, or like a version of it that we don’t know'));
    return read;
  }
  async #ask(path: string): Promise<WebAnswer> {
    if (this.kind === 'password') {
      if (!this.#session) await this.#signIn();
      else if (this.#now() - this.#session.at >= RENEW_AFTER_MS) await this.#renew();
    }
    const answer = await this.#send(path);
    if (answer.status !== 401 || this.kind === 'token') return answer;
    // The session has ended early, perhaps because the computer slept.
    await this.#renew();
    return this.#send(path);
  }
  async #send(path: string, ask: WebAsk = {}): Promise<WebAnswer> {
    try { return await this.#client.json(new URL(path, this.origin).href, ask); } catch (error) { throw BaserowProblem.from(error); }
  }
  async #signIn(): Promise<void> {
    if (this.#login?.kind !== 'password') throw new BaserowProblem('refused', phrase('The session with Baserow has ended'));
    const { email, password } = this.#login;
    this.#start(await this.#send(PATHS.signIn, { body: { email, password } }));
    this.#login = null;
  }
  async #renew(): Promise<void> {
    const refresh = this.#session?.refresh;
    this.#session = null;
    this.#start(await this.#send(PATHS.refresh, { body: { refresh_token: refresh } }));
  }
  #start(answer: WebAnswer): void {
    if (answer.status >= 400) {
      const code = fits(refusalShape, answer.value)?.error ?? '';
      throw new BaserowProblem('refused', (Object.hasOwn(SIGN_IN_REFUSALS, code) ? SIGN_IN_REFUSALS[code] : undefined) ?? phrase('Baserow refused to sign in ({status})', { status: String(answer.status) }));
    }
    if (fits(secondFactorShape, answer.value)) throw new BaserowProblem('refused', phrase('This account has a second factor. Make a database token in Baserow and use that'));
    const signedIn = this.#valid(answer, sessionShape);
    this.#session = { access: signedIn.access_token, refresh: signedIn.refresh_token, at: this.#now() };
  }
}
const byOrder = <T extends { order: number | null }>(list: readonly T[]): T[] => [...list].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
