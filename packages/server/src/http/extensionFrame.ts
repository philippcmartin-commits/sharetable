import type { FastifyInstance } from 'fastify';
import { EXTENSION_FRAME } from '@sharetable/shared';

export interface ExtensionFrame { html: string; headers: Record<string, string> }
const CSP = 'content-security-policy';
/** Whatever the page itself says: only our own app shows it, and it never is a page of this address, even if somebody opens it alone. So it reaches no cookie, and no route takes a request of it. */
const ALWAYS = "sandbox allow-scripts; frame-ancestors 'self'";

/** The same for everybody, so nobody has to be signed in. The app hands it the code afterwards. */
export function addExtensionFrame(server: FastifyInstance, { html, headers }: ExtensionFrame): void {
  const own = Object.fromEntries(Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]));
  // Two policies count both. A comma stands between them.
  const all = { ...own, [CSP]: [own[CSP], ALWAYS].filter((one) => one !== undefined).join(', '), 'x-frame-options': 'SAMEORIGIN', 'cache-control': 'no-cache' };
  server.get(EXTENSION_FRAME, (_request, reply) => reply.headers(all).type('text/html; charset=utf-8').send(html));
}
