import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { AppError, ROUTES, isId } from '@sharetable/shared';
import type { AnswerOf, ApiErrorBody, Route, RouteName, ThroughAi } from '@sharetable/shared';
import { throughAi } from '../http/throughAi.ts';
import { kindsOf } from '../http/params.ts';

/** Parts of a request to one route. What an AI sent is passed on as it is, because the route checks it. `once`: the idempotency key. */
interface Asked { params?: Readonly<Record<string, unknown>>; query?: Readonly<Record<string, unknown>>; body?: unknown; once?: unknown }
/** Sends a request to a route of this server and gives its answer, or throws the refusal of the route. */
export type Ask<R extends RouteName = RouteName> = <N extends R>(name: N, asked?: Asked) => Promise<AnswerOf<N>>;
/** On whose behalf. All of it comes from the request to `/mcp`. */
export interface OnBehalf { authorization: string; host: string; address: string; /** What a program in front said about the way here. */ proto?: string | undefined; ai: ThroughAi }

/**
 * Every call of a tool goes through the whole server once more, from the first hook on: host, limits, token, guard, size, schema, audit log,
 * idempotency. So a tool can never do more than its route, and nobody has to remember to check something here.
 */
export function askFor<R extends RouteName>(app: FastifyInstance, { authorization, host, address, proto, ai }: OnBehalf, allowed: readonly R[]): Ask<R> {
  return async (name, { params = {}, query, body, once } = {}) => {
    if (!allowed.includes(name)) throw new Error(`This tool may not use the route ${name}`);
    const { method, path }: Route = ROUTES[name];
    const search = query ? `?${new URLSearchParams(Object.entries(query).filter(([, value]) => value !== undefined).map(([key, value]) => [key, String(value)]))}` : '';
    const answer = await throughAi(ai, async () => app.inject({
      method, url: `${filled(path, params)}${search}`, remoteAddress: address,
      headers: {
        authorization, host, ...(proto === undefined ? {} : { 'x-forwarded-proto': proto }),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(once === undefined ? {} : { 'idempotency-key': createHash('sha256').update(String(once)).digest('hex') }),
      },
      ...(body === undefined ? {} : { payload: JSON.stringify(body) }),
    }));
    const said: unknown = answer.json();
    if (answer.statusCode === 200) return said as AnswerOf<typeof name>;
    const { code, message, ...more } = (said as ApiErrorBody).error;
    throw new AppError(code, code === 'serverError' && more.requestId ? `${message} ${more.requestId}` : message, more);
  };
}

/** Only real IDs get into the address, so that no argument can lead to another route. */
function filled(path: string, params: Readonly<Record<string, unknown>>): string {
  return path.replace(/:(\w+)/g, (_, name: string) => {
    const value = params[name];
    const kinds = kindsOf(name);
    if (!kinds.some((kind) => isId(kind, value))) throw new AppError('invalidValue', `Expected an ID like ${kinds.map((kind) => EXAMPLES[kind] ?? kind).join(' or ')}`, { path: [name] });
    return String(value);
  });
}
const EXAMPLES: Partial<Record<string, string>> = { base: 'app…', table: 'tbl…', field: 'fld…', view: 'viw…', record: 'rec…', interface: 'itf…', page: 'pag…', automation: 'wfl…', run: 'run…', comment: 'com…' };
