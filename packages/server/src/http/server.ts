import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';
import fastify from 'fastify';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { AppError, BODY_LIMITS, routeList } from '@sharetable/shared';
import type { Actor, AnswerOf, BodyOf, Door, FileDownload, QueryOf, RouteName } from '@sharetable/shared';
import { FileAnswer, LeavingAnswer, PageAnswer, SessionAnswer, fileHeaders } from './answers.ts';
import { addAppFiles } from './appFiles.ts';
import type { AppFiles } from './appFiles.ts';
import { ARRIVAL, HEADERS_MS, watchArrival } from './arrival.ts';
import type { Arrival, ArrivalLimits } from './arrival.ts';
import { errorAnswer } from './errors.ts';
import { languageOf } from './language.ts';
import { inLanguage } from '../language/inLanguage.ts';
import { addExtensionFrame } from './extensionFrame.ts';
import type { ExtensionFrame } from './extensionFrame.ts';
import { addJoinCertificate } from './joinCertificate.ts';
import type { Live } from '../live/live.ts';
import { RequestCounter } from './limits.ts';
import { acceptWebSockets, addLiveRoute } from './live.ts';
import type { DoorKit } from './live.ts';
import { checkContent, checkRequest, countPerson, countRequest, identify } from './pipeline.ts';
import type { Identity, Incoming } from './pipeline.ts';
import type { Ports, SignedIn } from './ports.ts';
import { RequestAudit } from './requestAudit.ts';
import { RequestLog } from './requestLog.ts';
import { aiNow } from './throughAi.ts';
import { cookieName, hostAllowed, originAllowed, securityHeaders } from './security.ts';

export interface HandlerInput<N extends RouteName = RouteName> {
  /** Set on every route except public ones. */ actor: Actor;
  signedIn: SignedIn | null;
  /** Checked with the guard. Whoever builds a gate builds it with this. */ door: Door;
  params: Record<string, string>; query: QueryOf<N>; body: BodyOf<N>;
  address: string; device: string; sessionSecret: string | undefined; /** Cookie of a browser that has signed in before. */ deviceSecret: string | undefined; idempotencyKey: string | undefined;
  /** The cookie of a browser that went to a provider. */ leavingSecret: string | undefined; /** The page that asks, checked for every change. */ origin: string | undefined;
  /** Of a link to a form, for a request whose body is a file. */ formSecret: string | undefined;
  /** More for the audit entry of this request. Never values, secrets or addresses of links. */ note(details: Record<string, unknown>, targetId?: string): void;
  /** This work writes its own audit entry in the transaction of its change. Say so first; without it this layer adds one to the first transaction. */ auditItself(): void;
  /** Its entry is written, so this layer adds none. */ auditWritten(): void;
  /** For work that goes on after the answer, such as an export: the entry is written when the returned function is called. */ auditLater(): (details: Record<string, unknown>) => void;
  /** The one uploaded file of a multipart request. `mostBytes`: another limit than the one in the settings. */ upload(mostBytes?: number): ReturnType<FastifyRequest['file']>;
  /** Who it is and whether they may, once more: after a file, which can take minutes. */ checkAgain(): void;
}
/** `undefined` for "done": it is sent as {}. */
type Answering<N extends RouteName> = AnswerOf<N> extends FileDownload ? FileAnswer
  : AnswerOf<N> | SessionAnswer<AnswerOf<N>> | LeavingAnswer<AnswerOf<N>> | PageAnswer | (Record<string, never> extends AnswerOf<N> ? undefined | void : never);
export type Handlers = { [N in RouteName]: (input: HandlerInput<N>) => Answering<N> | Promise<Answering<N>> };
interface ServerOptions {
  ports: Ports; handlers: Handlers; https: boolean;
  /** Names and ports people may use in the address bar. */ allowedHosts: readonly string[];
  /** Largest upload in bytes, asked for each upload because it is a setting. */ uploadLimit(): number;
  /** Tests take shorter ones. */ arrival?: ArrivalLimits;
  /** Without it there are no live updates. It is closed together with the server. */ live?: Live;
  /** Without it only the API answers. */ app?: AppFiles | null;
  /** The empty page in which the browser runs an extension, away from the app. */ frame?: ExtensionFrame;
  /** For others than this computer. Closing it doesn't end the live updates of the main server. `mayConnect`: whoever else tries is cut off before a word. */
  door?: { tls: { cert: string; key: string } | null; mayConnect: ((address: string) => boolean) | null; /** The program in front has the certificate and says who is asking. */ isProxied: boolean;
    /** Whether this is the address of another program before that one. */ isBefore(address: string): boolean };
  /** Of the authority, as PEM. Only the door with an own certificate has one. */ joinCertificate?: string;
  /** The door for programs with an AI, which is no route of `ROUTES`. It lives in `../mcp`. */
  ai?: { add(app: FastifyInstance, kit: DoorKit): void; /** Then this address is one that doesn't exist, in every way. */ isClosed(url: string): boolean };
}
/** No route and no file has this address. */
const NOWHERE = '/closed';
interface Known { identity: Identity | null; arrival: Arrival }

export async function buildServer(options: ServerOptions): Promise<FastifyInstance> {
  const { ports, https, door } = options;
  const counter = new RequestCounter();
  const log = new RequestLog((entry) => { ports.log(entry); }, () => ports.now());
  const headers = securityHeaders(https);
  const known = new WeakMap<FastifyRequest, Known>();

  const answerError = (error: unknown, request: FastifyRequest, reply: FastifyReply, route: string, started = performance.now()): FastifyReply => {
    // Already answered: the request took too long, and now the work notices that its connection is gone.
    if (reply.sent) return reply;
    const answer = inLanguage(languageOf(request), () => errorAnswer(error, request.id));
    log.add({
      requestId: request.id, route, status: answer.status, ms: Math.round(performance.now() - started), userId: known.get(request)?.identity?.userId ?? null,
      ...(answer.unexpected ? { error: stackOf(error) } : {}),
    });
    const wait = answer.body.error.retryAfter;
    if (wait !== undefined) reply.header('retry-after', String(wait));
    return reply.code(answer.status).header('cache-control', 'no-store').type('application/json; charset=utf-8').send(answer.body);
  };
  /** Every request starts here, also one with an address that Fastify can't read. */
  const enter = (request: FastifyRequest, reply: FastifyReply): void => {
    reply.headers(headers);
    if (!request.ws) known.set(request, { identity: null, arrival: watchArrival(request, reply, options.arrival ?? ARRIVAL, () => { tooSlow(request, reply); }) });
    countRequest('all', request.ip, ports, counter);
    // Otherwise passwords would travel in the clear between the browser and the proxy, and nobody would notice.
    if (door?.isProxied && header(request, 'x-forwarded-proto') !== 'https') throw new AppError('invalidRequest', 'The proxy has to offer HTTPS only, and to say so with X-Forwarded-Proto');
    if (!hostAllowed(request.headers.host, options.allowedHosts)) throw new AppError('invalidRequest', 'This server is not known under this name');
  };
  /** Browsers try an address that somebody types without "https://" first. Only for a page: what a program sends has been read on its way already, so it shall notice. */
  const pageOverHttps = (request: FastifyRequest): string | null => {
    const { host, upgrade } = request.headers;
    if (!door?.isProxied || header(request, 'x-forwarded-proto') !== 'http' || request.method !== 'GET' || upgrade !== undefined || request.url.startsWith('/api/')) return null;
    return host !== undefined && hostAllowed(host, options.allowedHosts) ? `https://${host}${request.url}` : null;
  };
  const tooSlow = (request: FastifyRequest, reply: FastifyReply): void => {
    if (reply.sent) { request.raw.destroy(); return; }
    reply.raw.once('finish', () => { request.raw.destroy(); });
    answerError(new AppError('tooSlow', 'The request took too long to arrive'), request, reply.header('connection', 'close'), 'too slow');
  };

  // Fastify's own log would contain addresses with IDs and secrets; ours has its own short form. The time for a body is in `arrival.ts`.
  const app = fastify({
    logger: false, bodyLimit: BODY_LIMITS.public, exposeHeadRoutes: false, requestTimeout: 0,
    // Only what the program in front wrote itself: the last address in the list, or the last one that isn't another program an admin has named.
    trustProxy: door?.isProxied ? (address: string, hop: number) => hop === 0 || door.isBefore(address) : false,
    ...(door?.tls ? { https: { ...door.tls, minVersion: 'TLSv1.2', headersTimeout: HEADERS_MS, handshakeTimeout: HEADERS_MS } } : { http: { headersTimeout: HEADERS_MS } }) as { http: { headersTimeout: number } },
    rewriteUrl: ({ url = '/' }) => (options.ai?.isClosed(url) ? NOWHERE : url),
    frameworkErrors(error, request, reply) {
      // Node no longer looks after a connection that asked for a WebSocket, so it would stay open for good.
      if (request.headers.upgrade !== undefined) reply.raw.once('finish', () => { request.raw.socket.destroy(); });
      try { enter(request, reply); } catch (refused) { answerError(refused, request, reply, 'unknown'); return; }
      answerError(error, request, reply, 'unknown');
    },
  });
  const { mayConnect } = door ?? {};
  if (mayConnect) app.server.prependListener('connection', (socket) => { if (!mayConnect(socket.remoteAddress ?? '')) socket.destroy(); });
  await app.register(cookie);
  await app.register(multipart, { limits: { files: 1, fields: 0, parts: 1, headerPairs: 50 } });
  if (options.live) await acceptWebSockets(app, options.live, !door);
  app.addHook('onRequest', async (request, reply) => {
    const secure = pageOverHttps(request);
    if (secure === null) { enter(request, reply); return; }
    countRequest('all', request.ip, ports, counter);
    return reply.headers(headers).redirect(secure, 308);
  });
  app.addHook('onClose', async () => { log.close(); });
  app.setErrorHandler((error, request, reply) => answerError(error, request, reply, 'before the route')); // no text
  app.setNotFoundHandler((request, reply) => answerError(new AppError('notFound', 'There is nothing at this address'), request, reply, 'unknown'));
  const kitFor = (name: string): DoorKit => ({ ports, https, counter, log, refuse: (error, request, reply) => answerError(error, request, reply, name) });
  if (options.live) addLiveRoute(app, options.live, kitFor('live'));
  options.ai?.add(app, kitFor('mcp'));
  if (options.joinCertificate !== undefined) addJoinCertificate(app, options.joinCertificate, kitFor('join'));

  if (options.frame) addExtensionFrame(app, options.frame);
  if (options.app) addAppFiles(app, options.app);
  for (const route of routeList) {
    const { name } = route;
    const isPublic = route.guard.kind === 'public';
    const handler = options.handlers[name] as (input: HandlerInput) => unknown;
    const incomingOf = (request: FastifyRequest): Incoming => ({
      authorization: request.headers.authorization, cookie: request.cookies[cookieName(https)], csrf: header(request, 'x-csrf-token'),
      ownOrigin: originAllowed(request.headers.origin, request.headers.host, https), address: request.ip, params: request.params as Record<string, string>, query: request.query, body: request.body, ai: aiNow(),
    });
    const auditOf = (request: FastifyRequest): RequestAudit => new RequestAudit(route, ports, request.ip, () => known.get(request)?.identity ?? { userId: null, targetId: null, door: { via: 'base' }, actor: null });
    /** Who it is and whether they may, for this moment. `count`: only the first time. */
    const check = (request: FastifyRequest, count: boolean): Identity => {
      const incoming = incomingOf(request);
      const identity = identify(route, incoming, ports, count ? null : known.get(request)?.identity);
      Object.assign(known.get(request) ?? {}, { identity });
      if (count) countPerson(route, identity, request.ip, ports, counter);
      checkRequest(name, route, incoming, identity, ports);
      return identity;
    };
    const refuse = (error: unknown, request: FastifyRequest, reply: FastifyReply, audit: RequestAudit, reached: boolean, started: number): FastifyReply => {
      const reason = error instanceof AppError ? error.code : 'serverError';
      // A stranger who is turned away before the handler leaves a line in the log, not in the audit log. Nor can anyone fill it with too many requests.
      if ((known.get(request)?.identity?.actor || reached) && reason !== 'tooManyRequests') {
        try { audit.failed(reason); } catch (second) {
          // The answer is about the entry that could not be saved, so the first error would be lost.
          if (reason === 'serverError') log.add({ requestId: request.id, route: name, status: 500, ms: 0, userId: known.get(request)?.identity?.userId ?? null, error: stackOf(error) });
          return answerError(second, request, reply, name, started);
        }
      }
      return answerError(error, request, reply, name, started);
    };

    app.route({
      method: route.method, url: route.path, bodyLimit: BODY_LIMITS[route.takes && route.takes !== 'file' ? route.takes : isPublic ? 'public' : 'usual'],
      // Before the body is read, so that nobody who may not use the route makes the server read and take apart a large one.
      onRequest: async (request, reply) => {
        const started = performance.now();
        try {
          if (route.guard.kind === 'public') countRequest(route.guard.often ? 'often' : 'public', request.ip, ports, counter);
          check(request, true);
          if (route.takes === 'file') known.get(request)?.arrival.allowLong();
        } catch (error) { return refuse(error, request, reply, auditOf(request), false, started); }
        return undefined;
      },
      handler: async (request, reply) => {
        const started = performance.now();
        const audit = auditOf(request);
        let reached = false;
        try {
          const identity = route.method === 'GET' ? known.get(request)?.identity ?? check(request, false) : check(request, false);
          const { query, body } = checkContent(route, incomingOf(request));
          reached = true;
          const answer = await audit.run(() => inLanguage(languageOf(request), () => handler({
            actor: identity.actor as Actor, signedIn: identity.signedIn, door: identity.door, params: request.params as Record<string, string>, query: query as never, body: body as never,
            address: request.ip, device: (header(request, 'user-agent') ?? '').slice(0, 200), idempotencyKey: header(request, 'idempotency-key'), formSecret: header(request, 'x-form-secret'),
            sessionSecret: request.cookies[cookieName(https)], deviceSecret: request.cookies[cookieName(https, 'device')], leavingSecret: request.cookies[cookieName(https, 'sso')], origin: request.headers.origin,
            note: (details, targetId) => { audit.note(details, targetId); }, auditItself: () => { audit.byItself(); }, auditWritten: () => { audit.written(); }, auditLater: () => audit.later(),
            checkAgain: () => { check(request, false); },
            upload: (mostBytes = options.uploadLimit()) => request.file({ limits: { fileSize: mostBytes } }),
          })));
          try { audit.done(); } catch (failed) { discard(answer); throw failed; }
          if (reply.sent) { discard(answer); return reply; }
          log.add({ requestId: request.id, route: name, status: 200, ms: Math.round(performance.now() - started), userId: identity.userId });
          return send(answer, reply, https);
        } catch (error) { return refuse(error, request, reply, audit, reached, started); }
      },
    });
  }
  return app;
}
const stackOf = (error: unknown): string => (error instanceof Error ? error.stack ?? error.message : 'unknown');
/** A file that nobody gets must not stay open. */
const discard = (answer: unknown): void => { if (answer instanceof FileAnswer) answer.stream.destroy(); };
const header = (request: FastifyRequest, name: string): string | undefined => { const value = request.headers[name]; return Array.isArray(value) ? value[0] : value; };

function send(answer: unknown, reply: FastifyReply, https: boolean): FastifyReply {
  reply.header('cache-control', 'no-store');
  if (answer instanceof FileAnswer) return reply.headers(fileHeaders(answer)).send(answer.stream);
  if (answer instanceof SessionAnswer) {
    const base = { path: '/', httpOnly: true, secure: https, sameSite: 'strict' } as const;
    if (answer.secret === null) reply.clearCookie(cookieName(https), base);
    else reply.setCookie(cookieName(https), answer.secret, { ...base, maxAge: answer.maxAgeSeconds });
    if (answer.device) reply.setCookie(cookieName(https, 'device'), answer.device.secret, { ...base, maxAge: answer.device.maxAgeSeconds });
    return reply.send(answer.body ?? {});
  }
  if (answer instanceof PageAnswer) return reply.redirect(answer.path, 303);
  if (answer instanceof LeavingAnswer) {
    // `lax`, because the browser comes back from another site.
    return reply.setCookie(cookieName(https, 'sso'), answer.secret, { path: '/', httpOnly: true, secure: https, sameSite: 'lax', maxAge: answer.maxAgeSeconds }).send(answer.body);
  }
  return reply.type('application/json; charset=utf-8').send(answer ?? {});
}
