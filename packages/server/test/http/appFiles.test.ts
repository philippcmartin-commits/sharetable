import { mkdirSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { join } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { Running } from '../../src/app/start.ts';
import { readAppFiles } from '../../src/http/appFiles.ts';
import { dataFolder, startIn } from '../app/client.ts';

let running: Running;
const folder = dataFolder();
beforeAll(async () => {
  mkdirSync(join(folder, 'files'));
  mkdirSync(join(folder, '.vite'));
  writeFileSync(join(folder, 'index.html'), '<!doctype html><title>App</title>');
  writeFileSync(join(folder, 'files', 'index-abc.js'), 'console.log("app")');
  writeFileSync(join(folder, 'files', 'worker-abc.mjs'), 'export {}');
  writeFileSync(join(folder, '.vite', 'manifest.json'), '{}');
  writeFileSync(join(folder, 'app.webmanifest'), '{"name":"App"}');
  running = await startIn(dataFolder(), { appFolder: folder });
});
/** Without `fetch`, which would tidy up the address first. */
const ask = (path: string, headers: Record<string, string> = {}): Promise<{ status: number; headers: Record<string, unknown>; body: Buffer }> => new Promise((resolve, reject) => {
  const { hostname, port } = new URL(running.url);
  request({ hostname, port, path, headers }, (answer) => {
    const parts: Buffer[] = [];
    answer.on('data', (part: Buffer) => parts.push(part)).on('end', () => { resolve({ status: answer.statusCode ?? 0, headers: answer.headers, body: Buffer.concat(parts) }); });
  }).on('error', reject).end();
});

describe('the app in the browser', () => {
  it('has its page at every address of the app, asked for each time', async () => {
    const [base, table, view, record] = [newId('base'), newId('table'), newId('view'), newId('record')];
    for (const path of ['/', '/setup', '/first-steps', '/first-steps?for=always', '/join', '/f', '/invite', '/reset', '/account', '/admin', '/admin/users', `/${base}`, `/${base}/trash`, `/${base}/${table}`, `/${base}/${table}/${view}/${record}`, `/${base}/${table}/${record}`, '/?x=1']) {
      const answer = await ask(path);
      expect([path, answer.status, answer.headers['cache-control'], answer.headers['content-type']]).toEqual([path, 200, 'no-cache', 'text/html; charset=utf-8']);
      expect(String(answer.headers['content-security-policy'])).toContain("script-src 'self'");
      expect(answer.headers['x-frame-options']).toBe('DENY');
    }
  });
  it('keeps an interface by link out of search engines, and only that', async () => {
    const looks = await ask('/v');
    expect([looks.status, looks.headers['x-robots-tag'], looks.headers['referrer-policy'], looks.headers['x-frame-options']]).toEqual([200, 'noindex, nofollow', 'no-referrer', 'DENY']);
    expect((await ask('/')).headers['x-robots-tag']).toBeUndefined();
  });
  it('sends files that a browser may keep, compressed when it can read that', async () => {
    const plain = await ask('/files/index-abc.js');
    expect([plain.status, plain.body.toString(), plain.headers['content-encoding']]).toEqual([200, 'console.log("app")', undefined]);
    expect(plain.headers['cache-control']).toContain('immutable');
    const small = await ask('/files/index-abc.js', { 'accept-encoding': 'gzip, br;q=1' });
    expect([small.headers['content-encoding'], brotliDecompressSync(small.body).toString()]).toEqual(['br', 'console.log("app")']);
  });
  it('sends a module as JavaScript, or the browser would refuse the worker for PDF files', async () => {
    expect((await ask('/files/worker-abc.mjs')).headers['content-type']).toBe('text/javascript; charset=utf-8');
  });
  it('has the files with a fixed name, for home screens, and asks for them each time', async () => {
    const answer = await ask('/app.webmanifest?x=1');
    expect([answer.status, answer.body.toString(), answer.headers['cache-control'], answer.headers['content-type']]).toEqual([200, '{"name":"App"}', 'no-cache', 'application/manifest+json; charset=utf-8']);
  });
  it('knows nothing else, and no address becomes a path on the disk', async () => {
    const others = ['/files/', '/files/index.html', '/files/..%2findex.html', '/files/../index.html', '/files/..%5c..%5cindex.html', '/../package.json', '/%2e%2e/%2e%2e/secret.key', '/index.html', '/files/app.webmanifest', '//app.webmanifest', '/.vite/manifest.json',
      '/api/v1/nothing', '/api', '/admin/users/more', '/files/__proto__', '/files/constructor', '//example.com/', '/appShort', `/${newId('base')}/${newId('view')}`, '/files/%00', '/%'];
    for (const path of others) {
      const answer = await ask(path);
      expect([path, answer.status < 500 && answer.status >= 400, String(answer.headers['content-type'])]).toEqual([path, true, 'application/json; charset=utf-8']);
    }
  });
  it('refuses a name that another website points at this computer', async () => {
    expect((await ask('/', { host: 'evil.example' })).status).toBe(400);
  });
  it('starts without a built app, and does not take files of an unknown kind', async () => {
    expect(readAppFiles(dataFolder())).toBeNull();
    writeFileSync(join(folder, 'files', 'notes.txt'), 'x');
    expect(() => readAppFiles(folder)).toThrow('unknown kind');
  });
});
