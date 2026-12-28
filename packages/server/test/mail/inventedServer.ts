import { createServer } from 'node:net';
import type { AddressInfo, Socket } from 'node:net';
import { TLSSocket, createSecureContext, createServer as createTlsServer } from 'node:tls';

export interface Taken { from: string; to: string; data: string; /** Subject and text, decoded. */ subject: string; text: string; /** null: it is only plain text. */ html: string | null }
export interface FakeOptions {
  certificate?: { cert: string; key: string }; /** Encrypted from the first byte. */ tls?: boolean;
  /** What it says it can do. */ abilities?: string[]; password?: string;
  /** Answers instead of the usual ones, by the first word of a command, "greeting" or "end" (of the text). null: silence. */ answers?: Record<string, string | null>;
}

/** A mail server of our own on 127.0.0.1 that sends nothing on. `answers` can be changed at any time. Tests take `fakeServer`, which also stops it. */
export async function inventedMailServer(options: FakeOptions = {}) {
  const { certificate, password = 'invented-Words-17' } = options;
  const answers: Record<string, string | null> = { ...options.answers };
  const abilities = options.abilities ?? ['AUTH PLAIN LOGIN', ...(certificate && !options.tls ? ['STARTTLS'] : [])];
  const [taken, commands, sockets]: [Taken[], string[], Set<Socket>] = [[], [], new Set()];
  let [connections, texts] = [0, 0];

  const talk = (socket: Socket, isSecure: boolean): void => {
    let [buffer, mode, from, to, user] = ['', 'command' as 'command' | 'text' | 'user' | 'password' | 'over', '', '', ''];
    const say = (key: string, usual: string): void => { const text = key in answers ? answers[key] : usual; if (text) socket.write(`${text}\r\n`); };
    const signIn = (name: string, word: string): void => { say('sign in', name === 'sender' && word === password ? '235 Welcome' : '535 5.7.8 Wrong password for sender'); };
    const onLine = (line: string): void => {
      if (mode === 'user') { user = Buffer.from(line, 'base64').toString(); mode = 'password'; socket.write('334 UGFzc3dvcmQ6\r\n'); return; }
      if (mode === 'password') { mode = 'command'; signIn(user, Buffer.from(line, 'base64').toString()); return; }
      commands.push(`${isSecure ? 'secure ' : ''}${line}`);
      const word = (/^\w+/.exec(line)?.[0] ?? '').toUpperCase();
      if (word === 'EHLO') say(word, ['fake.example.com', ...abilities.filter((one) => !(isSecure && one === 'STARTTLS'))].map((text, index, all) => `250${index === all.length - 1 ? ' ' : '-'}${text}`).join('\r\n'));
      else if (word === 'STARTTLS') {
        say(word, '220 Go ahead');
        if (word in answers && !answers[word]?.startsWith('220')) return;
        mode = 'over';
        socket.off('data', onData);
        const secure = new TLSSocket(socket, { isServer: true, secureContext: createSecureContext(certificate) });
        secure.on('error', () => {});
        talk(secure, true);
      } else if (word === 'AUTH' && line.startsWith('AUTH PLAIN ')) { const [, name = '', secret = ''] = Buffer.from(line.slice(11), 'base64').toString().split('\0'); signIn(name, secret); }
      else if (word === 'AUTH') { mode = 'user'; socket.write('334 VXNlcm5hbWU6\r\n'); }
      else if (word === 'MAIL') { from = /<(.*)>/.exec(line)?.[1] ?? ''; say(word, '250 OK'); }
      else if (word === 'RCPT') { to = /<(.*)>/.exec(line)?.[1] ?? ''; say(word, '250 OK'); }
      else if (word === 'DATA') { say(word, '354 Go'); if (!(word in answers)) mode = 'text'; }
      else if (word === 'QUIT') socket.end('221 Bye\r\n');
      else say(word, '500 What?');
    };
    const onData = (data: Buffer): void => {
      // Silence is silence: the beginning of an encrypted connection is random, and now and then a part of it looks like a line.
      if (answers['greeting'] === null) return;
      buffer += data.toString('latin1');
      while (mode !== 'over') {
        const end = buffer.indexOf(mode === 'text' ? '\r\n.\r\n' : '\r\n');
        if (end < 0) return;
        const part = buffer.slice(0, end);
        buffer = buffer.slice(end + (mode === 'text' ? 5 : 2));
        if (mode === 'text') { mode = 'command'; texts += 1; if (!('end' in answers)) taken.push({ from, to, ...opened(part.replace(/^\.\./gm, '.')) }); say('end', '250 Taken'); } else onLine(part);
      }
    };
    socket.on('data', onData);
  };
  const onConnection = (socket: Socket): void => {
    connections += 1;
    sockets.add(socket);
    socket.on('error', () => {}).on('close', () => { sockets.delete(socket); });
    if ('greeting' in answers) { if (answers['greeting']) socket.write(`${answers['greeting']}\r\n`); } else socket.write('220 fake.example.com ready\r\n');
    talk(socket, options.tls === true);
  };
  const server = options.tls ? createTlsServer({ ...certificate }, onConnection).on('tlsClientError', () => {}) : createServer(onConnection);
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const stop = (): Promise<void> => new Promise((resolve) => { for (const socket of sockets) socket.destroy(); server.close(() => { resolve(); }); });
  return { port: (server.address() as AddressInfo).port, stop, answers, taken, commands, sockets, get connections() { return connections; }, /** Also those it didn't take. */ get texts() { return texts; } };
}

function opened(data: string): Omit<Taken, 'from' | 'to'> {
  const [head = '', body = ''] = data.split(/\r\n\r\n/);
  const subject = /^Subject: (.*(?:\r\n .*)*)/m.exec(head)?.[1] ?? '';
  const boundary = /^Content-Type: multipart\/alternative; boundary="([^"]+)"/m.exec(head)?.[1];
  const read = (text: string): string => Buffer.from(text, 'base64').toString('utf8');
  if (boundary === undefined) return { data, subject: decodeWords(subject), text: read(body), html: null };
  const parts = data.slice(head.length).split(`--${boundary}`).slice(1, -1).map((part) => { const [kind = '', inside = ''] = part.split(/\r\n\r\n/); return { kind, inside: read(inside) }; });
  const of = (kind: string): string | undefined => parts.find((part) => part.kind.includes(kind))?.inside;
  return { data, subject: decodeWords(subject), text: of('text/plain') ?? '', html: of('text/html') ?? null };
}
/** As a mailbox shows it: words next to each other belong together. */
export const decodeWords = (text: string): string => text.replace(/\r\n /g, ' ').replace(/(?<=\?=) (?==\?)/g, '').replace(/=\?utf-8\?B\?([^?]*)\?=/g, (_, word: string) => Buffer.from(word, 'base64').toString('utf8'));
