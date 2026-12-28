import type { FastifyInstance } from 'fastify';
import { JOIN_CERTIFICATE } from '@sharetable/shared';
import type { DoorKit } from './live.ts';
import { countRequest } from './pipeline.ts';

/**
 * The certificate of the authority, for a computer that doesn't know it yet (decision 030). Every connection to this door could show it, so it is no secret. No route
 * of `ROUTES`, because only one door has it: at every other one the address is as unknown as any.
 */
export function addJoinCertificate(app: FastifyInstance, certificate: string, { ports, counter, log, refuse }: DoorKit): void {
  app.get(JOIN_CERTIFICATE, (request, reply) => {
    try { countRequest('public', request.ip, ports, counter); } catch (error) { return refuse(error, request, reply); }
    log.add({ requestId: request.id, route: 'join', status: 200, ms: 0, userId: null });
    return reply.headers({ 'cache-control': 'no-store', 'content-disposition': 'attachment; filename="sharetable.crt"' }).type('application/x-x509-ca-cert').send(certificate);
  });
}
