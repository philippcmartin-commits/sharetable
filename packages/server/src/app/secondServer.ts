import type { Server as HttpsServer } from 'node:https';
import { framePage } from '@sharetable/extension-kit';
import { buildServer } from '../http/server.ts';
import type { AppFiles } from '../http/appFiles.ts';
import { aiDoor } from '../mcp/door.ts';
import type { Open } from '../network/door.ts';
import type { Parts } from './wire.ts';

const THIS_COMPUTER = '127.0.0.1';
const LAST_REQUESTS_MS = 5000;

/** The door for other devices: the same handlers and checks as the server for this computer, only over HTTPS. `everywhere`: tests must never listen on the network. */
export const secondServer = (parts: Pick<Parts, 'ports' | 'handlers' | 'live' | 'uploadLimit' | 'ai'>, app: AppFiles | null, everywhere = '0.0.0.0'): Open => async (options, allowedHosts) => {
  const isProxied = options.kind === 'proxy';
  const { ports, handlers, live, uploadLimit } = parts;
  const server = await buildServer({
    ports, handlers, live, uploadLimit, app, allowedHosts, https: true, frame: framePage(), ai: aiDoor(parts.ai), ...(isProxied ? {} : { joinCertificate: options.authority }),
    door: { tls: isProxied ? null : options.certificate, mayConnect: isProxied ? options.isProxy : null, isProxied, isBefore: isProxied ? options.isBefore : () => false },
  });
  try { await server.listen({ port: options.port, host: isProxied && !options.isProxy ? THIS_COMPUTER : everywhere }); } catch (error) { await server.close(); throw error; }
  return {
    // Connections that are open go on with the old one.
    useCertificate: ({ cert, key }) => { (server.server as unknown as HttpsServer).setSecureContext({ cert, key }); },
    async close() {
      const sweep = setInterval(() => { server.server.closeIdleConnections(); }, 50);
      const timer = setTimeout(() => { server.server.closeAllConnections(); }, LAST_REQUESTS_MS);
      try { await server.close(); } finally { clearInterval(sweep); clearTimeout(timer); }
    },
  };
};
