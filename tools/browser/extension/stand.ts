import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { rolldown } from 'rolldown';
import { framePage } from '../../../packages/extension-kit/src/index.ts';
import { securityHeaders } from '../../../packages/server/src/http/security.ts';
import { root } from '../../files.ts';

/** `real`: as people get it. `older`: a browser that doesn't know `connection-allowlist`. `kept`: as if taking away the names had failed. `open`: neither policy nor anything taken away, which shows that the test would notice. */
export type Kind = 'real' | 'older' | 'kept' | 'open';
export interface Stand { url: string; /** Requests to the app from anywhere but its own page. */ asked: string[]; script: string; stop(): void }

async function pageScript(): Promise<string> {
  const bundle = await rolldown({ input: join(root, 'tools/browser/extension/page.ts'), platform: 'browser', tsconfig: false });
  const { output } = await bundle.generate({ format: 'iife' });
  await bundle.close();
  if (output[0].code.includes('invalid_union')) throw new Error('The app side of the frame has zod in it, which the app does not load');
  return output[0].code;
}
const without = (headers: Record<string, string>, ...names: string[]): Record<string, string> => Object.fromEntries(Object.entries(headers).filter(([name]) => !names.includes(name)));

export async function stand(kind: Kind): Promise<Stand> {
  const page = framePage();
  const app = await pageScript();
  const isClosed = kind !== 'open';
  // The search for the names finds nothing any more. The policy allows the script by its sum, so that goes too.
  const keeps = (html: string): string => { const changed = html.replace('/rtc|webtransport/i', '/^nothing$/'); if (changed === html) throw new Error('The control does not find what it has to change'); return changed; };
  const html = kind === 'kept' || kind === 'open' ? keeps(page.html) : page.html;
  const headers = kind === 'real' ? page.headers : kind === 'older' ? without(page.headers, 'connection-allowlist')
    : kind === 'kept' ? { ...page.headers, 'content-security-policy': page.headers['content-security-policy']?.replace(/'sha256-[^']+'/, "'unsafe-inline'") ?? '' } : { 'content-type': 'text/html; charset=utf-8' };
  const own = securityHeaders(false);
  // What the server will send with the app: everything as it is, and frames from itself.
  const appHeaders = isClosed ? { ...own, 'content-security-policy': `${own['content-security-policy']}; frame-src 'self'` } : {};
  const asked: string[] = [];
  const server = createServer((request, response) => {
    const send = (type: string, body: string, more: Record<string, string> = {}): void => { response.writeHead(200, { 'content-type': type, ...more }).end(body); };
    if (request.url === '/') send('text/html; charset=utf-8', '<!doctype html><html lang="en"><title>The app</title><p id="line">Extension: Hostile</p><input id="own" aria-label="Own field"><script src="/page.js"></script></html>', { ...appHeaders, 'set-cookie': 'session=secret; SameSite=Lax' });
    else if (request.url === '/page.js') send('text/javascript', app, appHeaders);
    else if (request.url === '/frame') send('text/html; charset=utf-8', html, headers);
    else if (request.url === '/favicon.ico') response.writeHead(204).end();
    else { asked.push(`${request.method} ${request.url} ${request.headers.cookie ?? 'without a cookie'}`); send('text/plain', 'secret data', appHeaders); }
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { url: `http://localhost:${(server.address() as AddressInfo).port}/`, asked, script: /<script>([^]*)<\/script>/.exec(page.html)?.[1] ?? '', stop: () => { server.close(); server.closeAllConnections(); } };
}
