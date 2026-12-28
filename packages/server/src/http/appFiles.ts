import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import { constants, brotliCompressSync, gzipSync } from 'node:zlib';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { APP_PATH, VIEW_BY_LINK } from '@sharetable/shared';

const TYPES: Readonly<Record<string, string>> = {
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.html': 'text/html; charset=utf-8', '.wasm': 'application/wasm',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json; charset=utf-8',
};
interface AppFile { type: string; plain: Buffer; gzip: Buffer; brotli: Buffer }
/** The app in the browser: its page, the files that the build made, by name, and those with a fixed name beside the page (icons and the name of the app for home screens). */
export interface AppFiles { page: AppFile; files: ReadonlyMap<string, AppFile>; fixed: ReadonlyMap<string, AppFile> }

/**
 * Reads the built app into memory, once at the start. What isn't in this list can't be asked for, so no address ever becomes a path on the disk.
 * null: it hasn't been built.
 */
export function readAppFiles(folder: string): AppFiles | null {
  if (!existsSync(join(folder, 'index.html'))) return null;
  const read = (...path: string[]): AppFile => {
    const plain = readFileSync(join(folder, ...path));
    const type = TYPES[extname(path.at(-1) ?? '')];
    if (!type) throw new Error(`The app has a file of an unknown kind: ${path.join('/')}`);
    return { type, plain, gzip: gzipSync(plain, { level: 9 }), brotli: brotliCompressSync(plain, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }) };
  };
  const fixed = readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isFile() && entry.name !== 'index.html').map(({ name }) => name);
  return { page: read('index.html'), fixed: new Map(fixed.map((name) => [name, read(name)])), files: new Map(readdirSync(join(folder, 'files')).map((name) => [name, read('files', name)])) };
}

export function addAppFiles(server: FastifyInstance, app: AppFiles): void {
  // The name of a file changes with its content, so a browser may keep it. The page says which files count now and is asked for each time.
  server.get('/files/:name', (request, reply) => {
    const file = app.files.get((request.params as { name: string }).name);
    if (!file) { reply.callNotFound(); return reply; }
    return answer(request, reply.header('cache-control', 'public, max-age=31536000, immutable'), file);
  });
  server.get('/*', (request, reply) => {
    const path = request.url.split('?', 1)[0] ?? '';
    const file = app.fixed.get(path.slice(1));
    if (file) return answer(request, reply.header('cache-control', 'no-cache'), file);
    if (!APP_PATH.test(path)) { reply.callNotFound(); return reply; }
    // Whoever puts such a link somewhere public doesn't want its tables in a search engine.
    if (path === VIEW_BY_LINK) reply.header('x-robots-tag', 'noindex, nofollow');
    return answer(request, reply.header('cache-control', 'no-cache'), app.page);
  });
}
function answer(request: FastifyRequest, reply: FastifyReply, file: AppFile): FastifyReply {
  const accepted = String(request.headers['accept-encoding'] ?? '').split(',').map((one) => one.split(';', 1)[0]?.trim());
  const form = accepted.includes('br') ? 'brotli' : accepted.includes('gzip') ? 'gzip' : 'plain';
  if (form !== 'plain') reply.header('content-encoding', form === 'brotli' ? 'br' : 'gzip');
  return reply.header('vary', 'accept-encoding').type(file.type).send(file[form]);
}
