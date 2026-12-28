import { createSocket } from 'node:dgram';
import { once } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import type { Browser } from 'playwright-core';
import { CHANNEL } from '../channel.ts';

/** Never a real name. The browser of this test takes every name below it for this computer, so nothing is asked of a server for names either. */
const FAR = 'far.test';

/** Chrome with its own record of everything it does in the network. It also shows names that were only looked up. */
export async function recordedChrome(folder: string): Promise<{ browser: Browser; /** Closes it. All names below `FAR` that it had to do with. */ close(): Promise<string[]> }> {
  const record = join(folder, 'network.json');
  const browser = await chromium.launch({
    channel: CHANNEL, env: { ...process.env, TEMP: folder, TMP: folder, TMPDIR: folder } as Record<string, string>,
    // As people have it: Playwright switches off what loads something ahead.
    ignoreDefaultArgs: ['--disable-background-networking'],
    args: ['--mute-audio', `--host-resolver-rules=MAP *.${FAR} 127.0.0.1`, `--log-net-log=${record}`, '--net-log-capture-mode=Everything'],
  });
  return {
    browser,
    async close() {
      await browser.close();
      if (!existsSync(record)) throw new Error('The browser wrote no record of the network');
      return [...new Set([...readFileSync(record, 'utf8').matchAll(/([a-z0-9.-]+)\.far\.test/g)].map((found) => found[1] ?? ''))];
    },
  };
}

interface Outside {
  /** An address that says which way it belongs to. */ address(way: string): string; stun: string;
  /** So far: packets of WebRTC, and connections of any other kind. */ arrived(): { packets: number; connections: number };
  /** Of the names in the record, the ways that belong here. */ waysIn(names: readonly string[]): string[]; stop(): void;
}
/** Somebody who listens. `kind` stands in the names, so that several can be told apart in one record. */
export async function outside(kind: string): Promise<Outside> {
  let [packets, connections] = [0, 0];
  const udp = createSocket('udp4', () => { packets += 1; });
  udp.bind(0, '127.0.0.1');
  await once(udp, 'listening');
  // Counts connections and not requests: opening one says something already, and one with TLS never becomes a request here.
  const tcp = createServer((socket) => { connections += 1; socket.on('error', () => undefined); socket.on('data', () => { socket.end('HTTP/1.1 200 OK\r\naccess-control-allow-origin: *\r\ncontent-length: 1\r\nconnection: close\r\n\r\nx'); }); });
  tcp.listen(0, '127.0.0.1');
  await once(tcp, 'listening');
  const { port } = tcp.address() as AddressInfo;
  return {
    stun: `stun:127.0.0.1:${udp.address().port}`,
    address: (way) => `http://${way.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}.${kind}.${FAR}:${port}/x`,
    arrived: () => ({ packets, connections }),
    waysIn: (names) => [...new Set(names.filter((name) => name.endsWith(`.${kind}`)).map((name) => name.slice(0, -kind.length - 1).replace(/^n\d+-/, '').replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase())))].sort(),
    stop() { tcp.close(); udp.close(); },
  };
}
