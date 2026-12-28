import { connect } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { studioWithAi } from '../mcp/client.ts';

let studio: Awaited<ReturnType<typeof studioWithAi>>;
beforeAll(async () => { studio = await studioWithAi({ isOn: false }); });
afterAll(async () => { await studio.running.stop(); });

const BODY = '{"jsonrpc":"2.0","id":1,"method":"ping"}';
/** The first line exactly as given. Answers status, headers without the date, and body. */
const raw = (method: string, target: string, headers: string[] = []) => new Promise<{ status: string; rest: string }>((resolve) => {
  const { host, port } = new URL(studio.running.url);
  const socket = connect({ host: '127.0.0.1', port: Number(port) });
  let got = '';
  socket.setTimeout(5000, () => socket.destroy());
  socket.on('error', () => undefined);
  socket.on('data', (part) => { got += part.toString(); });
  socket.once('close', () => { const [status = '', ...rest] = got.split('\r\n'); resolve({ status, rest: rest.filter((line) => !line.toLowerCase().startsWith('date:')).join('\n') }); });
  socket.write([`${method} ${target} HTTP/1.1`, `Host: ${host}`, 'Connection: close', 'Content-Type: application/json', `Content-Length: ${method === 'POST' ? BODY.length : 0}`, ...headers].join('\r\n') + `\r\n\r\n${method === 'POST' ? BODY : ''}`);
});

describe('the door for programs with an AI, switched off', () => {
  for (const method of ['POST', 'GET', 'DELETE']) for (const way of ['/mcp', '//mcp', '/mcp/', '/%6dcp', '/MCP', '/mcp;x', '/./mcp', 'http://localhost/mcp', 'http://evil.example/mcp', 'https://localhost/%6dcp']) {
    it(`${method} ${way} answers like an unknown address`, async () => {
      const nothing = way.replace(/mcp|%6dcp/i, 'nix');
      expect(await raw(method, way)).toEqual(await raw(method, nothing));
    });
  }
});
