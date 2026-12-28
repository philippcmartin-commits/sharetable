import websocket from '@fastify/websocket';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { AppError, LIVE_CLOSE, LIVE_LIMITS, LIVE_PATH } from '@sharetable/shared';
import type { Route } from '@sharetable/shared';
import type { LiveSocket } from '../live/connection.ts';
import type { Live } from '../live/live.ts';
import { limitsFor } from './limits.ts';
import type { RequestCounter } from './limits.ts';
import { notFound } from './params.ts';
import { identify } from './pipeline.ts';
import type { Ports } from './ports.ts';
import type { RequestLog } from './requestLog.ts';
import { cookieName, originAllowed } from './security.ts';

const ROUTE: Route = { method: 'GET', path: LIVE_PATH, summary: 'Live updates', guard: { kind: 'signedIn', why: 'each message is worked out with the rights of the person' } }; // no text
const CONNECTS_PER_MINUTE = 60;

/** What a door needs that is no route of `ROUTES`, so that it keeps the same limits and answers errors the same way. */
export interface DoorKit { ports: Ports; https: boolean; counter: RequestCounter; log: RequestLog; refuse(error: unknown, request: FastifyRequest, reply: FastifyReply): FastifyReply }

/**
 * Before any other hook: whoever is turned away by a hook that ran earlier would keep an open socket.
 * `isMain`: the live updates end with this server. Otherwise only the connections that came through it do.
 */
export async function acceptWebSockets(app: FastifyInstance, live: Live, isMain: boolean): Promise<void> {
  await app.register(websocket, {
    options: { maxPayload: LIVE_LIMITS.messageBytes, perMessageDeflate: false },
    // A message that is too large or broken: the package has already said goodbye with a code of its own.
    errorHandler: (_error, socket: { close(code: number): void }) => { socket.close(LIVE_CLOSE.serverError); },
    preClose: async () => {
      if (isMain) await live.close();
      else for (const socket of (app.websocketServer as { clients: Set<{ close(code: number): void }> }).clients) socket.close(LIVE_CLOSE.serverStops);
    },
  });
}

/** The door to live updates. Host names are checked before, as for every request. Call it before the routes are added. */
export function addLiveRoute(app: FastifyInstance, live: Live, { ports, https, counter, log, refuse }: DoorKit): void {
  const cookieOf = (request: FastifyRequest): string => request.cookies[cookieName(https)] ?? '';
  app.addHook('onRequest', async (request) => { if (request.ws && request.routeOptions.url !== LIVE_PATH) throw notFound(); });

  /** Everything that turns someone away happens before the connection exists. */
  function check(request: FastifyRequest): void {
    if (!request.ws) throw notFound();
    if (!originAllowed(request.headers.origin, request.headers.host, https)) throw new AppError('wrongCsrfToken', 'This request did not come from the app');
    const session = (secret: string) => { const found = live.session(secret); return found && { ...found, confirmed: false }; };
    const { signedIn } = identify(ROUTE, { authorization: request.headers.authorization, cookie: cookieOf(request), csrf: undefined, ownOrigin: true, address: request.ip, params: {}, query: {}, body: {} }, { ...ports, session });
    const wait = counter.take(signedIn ? [{ key: `user ${signedIn.actor.userId} live`, perMinute: CONNECTS_PER_MINUTE }] : limitsFor('public', request.ip), ports.now()); // no text
    if (wait !== null) throw new AppError('tooManyRequests', 'Too many requests. Try again later.', { retryAfter: wait });
    if (!signedIn) throw new AppError('notSignedIn', 'Please sign in');
    if (signedIn.mustSetUpSecondFactor) throw new AppError('secondFactorNeeded', 'Set up an authenticator app first');
  }
  app.route({
    method: 'GET', url: LIVE_PATH, websocket: true,
    preValidation: async (request, reply) => { try { check(request); } catch (error) { return refuse(error, request, reply); } return undefined; },
    handler: (socket: LiveSocket, request) => {
      log.add({ requestId: request.id, route: 'live', status: 101, ms: 0, userId: null });
      live.open(socket, cookieOf(request));
    },
  });
}
