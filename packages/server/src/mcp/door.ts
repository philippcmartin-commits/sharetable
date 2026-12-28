import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { AI_PATH, AppError, BODY_LIMITS } from '@sharetable/shared';
import type { Actor, AiSettings, Id, Route } from '@sharetable/shared';
import { errorAnswer } from '../http/errors.ts';
import type { DoorKit } from '../http/live.ts';
import { REQUESTS_PER_MINUTE } from '../http/limits.ts';
import { countRequest, identify } from '../http/pipeline.ts';
import { originAllowed } from '../http/security.ts';
import { BATCH_MOST, RPC, RpcError, answered, failed, messagesIn } from './messages.ts';
import type { Message, RpcAnswer } from './messages.ts';
import { VERSIONS, VERSION_WITH_LISTS, answerTo } from './methods.ts';
import type { Session } from './methods.ts';

/** Bodies of one person that are being worked on at the same time. An AI rarely sends more than a few; a loop that doesn't wait does. */
const AT_ONCE = 10;
const ROUTE: Pick<Route, 'method' | 'guard' | 'tokens'> = { method: 'POST', guard: { kind: 'signedIn', why: 'every tool goes through its route' }, tokens: 'read' };
type TokenActor = Extract<Actor, { kind: 'token' }>;

export interface AiDoor {
  /** Asked anew for every request, so that switching off works at once. */ settings(): AiSettings;
  tokenName(tokenId: Id<'token'>): string | null;
  /** `calls`: tools that were called. `program`: only if it said its name this time. */ used(token: TokenActor, use: { calls: number; program?: string }): void;
}

/**
 * MCP over "streamable HTTP" as far as it needs no stream: every body is answered at once as JSON, and nothing is remembered between two of them.
 * So there is no session ID, and GET and DELETE, which are for streams and sessions, are not allowed.
 */
export const aiDoor = (door: AiDoor) => ({
  add: (app: FastifyInstance, kit: DoorKit): void => { addDoor(door, app, kit); },
  isClosed: (url: string): boolean => pathOf(url) === AI_PATH && !door.settings().isOn,
});
/** Fastify finds "/%6dcp" too, and "http://any.host/mcp", as proxies send it. */
function pathOf(url: string): string | null {
  try { return decodeURIComponent(url.replace(/^[a-z][a-z\d+.-]*:\/\/[^/?#]*/i, '').split(/[?#;]/, 1)[0] ?? ''); } catch { return null; }
}

function addDoor(door: AiDoor, app: FastifyInstance, { ports, https, counter, log, refuse }: DoorKit): void {
  const busy = new Map<string, number>();
  /** Switched off between the first line of the request and the end of its body. */
  const isGone = (reply: FastifyReply): boolean => { if (door.settings().isOn) return false; reply.callNotFound(); return true; };

  /** Only a token opens this door. A cookie is not even looked at: a page of somebody else could make a browser send it. */
  function tokenOf(request: FastifyRequest): TokenActor {
    const { origin, host, authorization } = request.headers;
    if (origin !== undefined && !originAllowed(origin, host, https)) throw new AppError('notAllowed', 'Pages of other websites can\'t use this address');
    const { actor } = identify(ROUTE, { authorization, cookie: undefined, csrf: undefined, ownOrigin: false, address: request.ip, params: {}, query: {}, body: {} }, ports);
    if (actor?.kind !== 'token') throw new AppError('notSignedIn', 'An API token is needed here: Authorization: Bearer …');
    return actor;
  }
  /** Whoever has no valid token is a stranger, and is counted like one. */
  function known(request: FastifyRequest): TokenActor {
    try { return tokenOf(request); } catch (error) { countRequest('public', request.ip, ports, counter); throw error; }
  }
  function turnedAway(error: unknown, request: FastifyRequest, reply: FastifyReply): FastifyReply {
    if (error instanceof AppError && error.code === 'notSignedIn') reply.header('www-authenticate', 'Bearer');
    return refuse(error, request, reply);
  }
  const tooMany = (retryAfter: number): AppError => new AppError('tooManyRequests', 'Too many requests. Try again later.', { retryAfter });

  app.route({
    method: 'POST', url: AI_PATH, bodyLimit: BODY_LIMITS.large,
    onRequest: async (request, reply) => {
      try {
        const { userId } = known(request);
        const wait = counter.take([{ key: `user ${userId} token`, perMinute: REQUESTS_PER_MINUTE.token }], ports.now());
        if (wait !== null) throw tooMany(wait);
        const running = busy.get(userId) ?? 0;
        if (running >= AT_ONCE) throw tooMany(1);
        busy.set(userId, running + 1);
        // Also when the other side hangs up, or the body never arrives.
        reply.raw.once('close', () => { const left = (busy.get(userId) ?? 1) - 1; if (left > 0) busy.set(userId, left); else busy.delete(userId); });
      } catch (error) { return turnedAway(error, request, reply); }
      return undefined;
    },
    errorHandler: (error, request, reply) => {
      const { status, unexpected } = errorAnswer(error, request.id);
      if (status !== 400 || unexpected) return turnedAway(error, request, reply);
      return reply.status(400).send(failed(null, RPC.parseError, 'This is not valid JSON'));
    },
    handler: async (request, reply) => {
      const started = performance.now();
      if (isGone(reply)) return reply;
      let token: TokenActor;
      try { token = tokenOf(request); } catch (error) { return turnedAway(error, request, reply); }
      const answer = await answerBody(request, token);
      log.add({ requestId: request.id, route: 'mcp', status: answer.status, ms: Math.round(performance.now() - started), userId: token.userId });
      reply.status(answer.status).header('cache-control', 'no-store');
      return answer.body === undefined ? reply.send() : reply.type('application/json; charset=utf-8').send(answer.body);
    },
  });
  app.route({
    method: ['GET', 'DELETE'], url: AI_PATH,
    // Before a body is read.
    onRequest: async (_request, reply) => reply.status(405).header('allow', 'POST').send(failed(null, RPC.invalidRequest, 'Only POST: this server keeps no stream and no session')),
    handler: async () => undefined,
  });

  async function answerBody(request: FastifyRequest, token: TokenActor): Promise<{ status: number; body?: object }> {
    const named = request.headers['mcp-protocol-version'];
    const version = VERSIONS.find((one) => one === (named ?? VERSION_WITH_LISTS));
    if (!version) return { status: 400, body: failed(null, RPC.invalidRequest, `This server knows the versions ${VERSIONS.join(', ')}`) };
    const read = messagesIn(request.body, version === VERSION_WITH_LISTS);
    if (typeof read === 'string') return { status: 400, body: failed(null, RPC.invalidRequest, read) };
    const use: { calls: number; program?: string } = { calls: 0 };
    const session: Session = {
      app, settings: door.settings(), tokenName: door.tokenName(token.tokenId) ?? '', token,
      authorization: request.headers.authorization ?? '', host: request.headers.host ?? '', address: request.ip, proto: request.headers['x-forwarded-proto']?.toString(),
      onCall: () => { use.calls += 1; }, onProgram: (name) => { use.program = name; },
    };
    const answers: RpcAnswer[] = [];
    // One after the other: the second often builds on the first.
    for (const message of read.messages.slice(0, BATCH_MOST)) { const answer = await answerMessage(session, message, request.id); if (answer) answers.push(answer); }
    if (use.calls > 0 || use.program !== undefined) door.used(token, use);
    const [first] = answers;
    if (!first) return { status: 202 };
    if (read.isList) return { status: 200, body: answers };
    return { status: read.messages[0]?.kind === 'broken' ? 400 : 200, body: first };
  }
  async function answerMessage(session: Session, message: Message, requestId: string): Promise<RpcAnswer | null> {
    if (message.kind === 'ignored') return null;
    if (message.kind === 'broken') return message.answer;
    try { return answered(message.id, await answerTo(session, message.method, message.params)); } catch (error) {
      if (error instanceof RpcError) return failed(message.id, error.code, error.message);
      log.add({ requestId, route: 'mcp', status: 500, ms: 0, userId: null, error: error instanceof Error ? error.stack ?? error.message : 'unknown' });
      return failed(message.id, RPC.internal, `Something went wrong. The server log has more under this ID: ${requestId}`);
    }
  }
}
