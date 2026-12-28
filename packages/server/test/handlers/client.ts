import type { FastifyInstance } from 'fastify';
import { routeList } from '@sharetable/shared';
import { prepareSetup } from '../../src/accounts/index.ts';
import { accountHandlers, accountPorts } from '../../src/handlers/accounts.ts';
import type { LogEntry } from '../../src/http/ports.ts';
import { buildServer } from '../../src/http/server.ts';
import type { Handlers } from '../../src/http/server.ts';
import { world } from '../accounts/world.ts';
import type { World } from '../accounts/world.ts';

export type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
export interface Answer { status: number; code: string | undefined; body: Record<string, any>; setCookies: string[] }

/** A browser: keeps its cookies and the CSRF token like the app does. */
export class Browser {
  readonly cookies = new Map<string, string>();
  csrf = '';
  readonly #app: FastifyInstance;
  constructor(app: FastifyInstance) { this.#app = app; }
  async send(method: Method, url: string, payload?: object, more: Record<string, string> = {}): Promise<Answer> {
    const cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
    const headers = { host: 'localhost:4300', origin: 'http://localhost:4300', 'x-csrf-token': this.csrf, ...(cookie ? { cookie } : {}), ...more };
    const answer = await this.#app.inject({ method, url: `/api/v1${url}`, headers, ...(payload ? { payload } : {}) });
    const setCookies = [answer.headers['set-cookie'] ?? []].flat();
    for (const { name, value, maxAge } of answer.cookies as { name: string; value: string; maxAge?: number }[]) if (value === '' || maxAge === 0) this.cookies.delete(name); else this.cookies.set(name, value);
    const body = answer.json() as Record<string, any>;
    if (typeof body['csrfToken'] === 'string') this.csrf = body['csrfToken'];
    return { status: answer.statusCode, code: body['error']?.code, body, setCookies };
  }
}

export interface Site { w: World; app: FastifyInstance; logs: LogEntry[]; setupCode: string; browser(): Browser }
/** The real accounts behind the real server. Rights inside bases are what the test allows. */
export async function site(): Promise<Site> {
  const w = world();
  const logs: LogEntry[] = [];
  const missing = Object.fromEntries(routeList.map(({ name }) => [name, () => { throw new Error(`${name} is not part of this test`); }])) as unknown as Handlers;
  const app = await buildServer({
    ports: { access: w.accounts.access, ...accountPorts(w.accounts), baseOf: () => null, baseOfInterface: () => null, interfaceOf: () => null, log: (entry) => logs.push(entry), now: () => w.accounts.clock().getTime() },
    handlers: { ...missing, ...accountHandlers(w.accounts) }, https: false, allowedHosts: ['localhost:4300'], uploadLimit: () => 1000,
  });
  return { w, app, logs, setupCode: prepareSetup(w.accounts) ?? '', browser: () => new Browser(app) };
}
