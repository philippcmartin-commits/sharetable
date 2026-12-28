import { connect, isIP } from 'node:net';
import type { Socket } from 'node:net';
import { connect as connectTls } from 'node:tls';
import type { TLSSocket } from 'node:tls';
import { isMailAddress, THIS_COMPUTER } from '@sharetable/shared';
import type { MailEncryption, MailProblem } from '@sharetable/shared';
import { SmtpError, SmtpTalk } from './smtpTalk.ts';
import type { SmtpReply } from './smtpTalk.ts';

export interface SmtpServer { host: string; port: number; encryption: MailEncryption; user: string | null; password: string | null }
interface Envelope { from: string; to: string; /** With headers, from `composeMail`. */ message: string }
export interface SmtpOptions {
  connectMs?: number; replyMs?: number; /** For everything together, up to the end of the text. */ totalMs?: number;
  /** For the answer to the whole mail. */ takenMs?: number;
  /** Right before the server gets the text. From then on nobody can say for sure that the mail did not arrive. */ onHandOver?: () => void;
  /** Ends it at once, for example when the server stops. */ signal?: AbortSignal;
  /** Instead of the certificate authorities that Node knows. For tests. */ ca?: string;
}

/** A server may look for viruses before it answers. RFC 5321 (4.5.3.2.6) asks for ten minutes: whoever gives up earlier and tries again sends the mail twice. */
const TAKEN_MS = 10 * 60_000;

/**
 * Hands one mail to a mail server and waits until it is taken. Resolves only then; every other end is an `SmtpError`.
 * `unconfirmed`: the server got all of it, and then the connection ended without an answer. Nobody knows whether the mail arrives.
 * The certificate is always checked, and nothing but the greeting is said before the connection is encrypted. Only to this computer it may stay open.
 */
export async function sendSmtp(server: SmtpServer, { from, to, message }: Envelope, options: SmtpOptions = {}): Promise<void> {
  const { connectMs = 15_000, replyMs = 30_000, totalMs = 90_000, takenMs = TAKEN_MS, signal } = options;
  if (server.encryption === 'none' && !THIS_COMPUTER.has(server.host)) throw new SmtpError('noEncryption');
  // An address with anything else would end the command and begin another one.
  if (!isMailAddress(from)) throw new SmtpError('senderRefused');
  if (!isMailAddress(to)) throw new SmtpError('recipientRefused', 553);
  if (signal?.aborted) throw new SmtpError('stopped');

  const open = new Set<Socket>();
  let talk: SmtpTalk | null = null;
  let isHandedOver = false;
  let giveUp: (error: SmtpError) => void = () => {};
  const ended = new Promise<never>((_, reject) => { giveUp = reject; });
  const cut = (problem: MailProblem): void => { const error = new SmtpError(problem); giveUp(error); talk?.fail(error); for (const socket of open) socket.destroy(); };
  const timer = setTimeout(() => { cut('tooSlow'); }, totalMs);
  const onAbort = (): void => { cut('stopped'); };
  signal?.addEventListener('abort', onAbort, { once: true });
  /** An error that nobody listens for would end the whole server, also between two steps. */
  const keep = (socket: Socket): void => { open.add(socket); socket.on('error', () => {}); };
  const work = async (): Promise<void> => {
    const first = server.encryption === 'tls' ? encrypted(server, options, null) : connect({ host: server.host, port: server.port });
    keep(first);
    await opened(first, server.encryption === 'tls' ? 'secureConnect' : 'connect', connectMs);
    // The name "localhost" is only a line in a file of the system.
    if (server.encryption === 'none' && !isThisComputer(first.remoteAddress)) throw new SmtpError('noEncryption');
    talk = new SmtpTalk(first, replyMs);
    const said = talk;
    const own = `[${isIP(first.localAddress ?? '') === 6 ? 'IPv6:' : ''}${first.localAddress ?? '127.0.0.1'}]`;
    expect(await said.ask(null), 'cannotConnect', 220);
    let abilities = expect(await said.ask(`EHLO ${own}`), 'notUnderstood', 250).lines;
    if (server.encryption === 'startTls') {
      if (!abilities.some((line) => /^STARTTLS$/i.test(line.trim()))) throw new SmtpError('noEncryption');
      expect(await said.ask('STARTTLS'), 'noEncryption', 220);
      said.pause();
      const safe = encrypted(server, options, first);
      keep(safe);
      await opened(safe, 'secureConnect', connectMs);
      said.switchTo(safe);
      abilities = expect(await said.ask(`EHLO ${own}`), 'notUnderstood', 250).lines;
    }
    if (server.user !== null) await signIn(said, server.user, server.password ?? '', abilities);
    expect(await said.ask(`MAIL FROM:<${from}>`), 'senderRefused', 250);
    expect(await said.ask(`RCPT TO:<${to}>`), 'recipientRefused', 250, 251);
    expect(await said.ask('DATA'), 'contentRefused', 354);
    if (said.isBroken) throw new SmtpError('cannotConnect');
    options.onHandOver?.();
    isHandedOver = true;
    clearTimeout(timer);
    // A line that begins with a dot would end the mail.
    expect(await said.ask(`${message.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..')}\r\n.`, takenMs), 'contentRefused', 250);
    said.end();
    open.clear();
  };
  try { await Promise.race([work(), ended]); } catch (error) {
    // With a number the server has said what happened to the mail.
    throw isHandedOver && error instanceof SmtpError && error.code === null ? new SmtpError('unconfirmed') : error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
    for (const socket of open) socket.destroy();
  }
}

function expect(reply: SmtpReply, problem: MailProblem, ...codes: number[]): SmtpReply {
  if (codes.includes(reply.code)) return reply;
  throw new SmtpError(problem, reply.code);
}
async function signIn(talk: SmtpTalk, user: string, password: string, abilities: readonly string[]): Promise<void> {
  const ways = new Set(abilities.flatMap((line) => (/^AUTH[ =]/i.test(line) ? line.slice(5).toUpperCase().split(/\s+/) : [])));
  const base64 = (text: string): string => Buffer.from(text, 'utf8').toString('base64');
  if (ways.has('PLAIN')) { expect(await talk.ask(`AUTH PLAIN ${base64(`\0${user}\0${password}`)}`), 'signInRefused', 235); return; }
  if (!ways.has('LOGIN')) throw new SmtpError('signInRefused');
  expect(await talk.ask('AUTH LOGIN'), 'signInRefused', 334);
  expect(await talk.ask(base64(user)), 'signInRefused', 334);
  expect(await talk.ask(base64(password)), 'signInRefused', 235);
}

/** Over `under`, or a connection of its own. The certificate has to be valid and made for this host. */
function encrypted({ host, port }: SmtpServer, { ca }: SmtpOptions, under: Socket | null): TLSSocket {
  return connectTls({ host, port, ...(under ? { socket: under } : {}), ...(isIP(host) ? {} : { servername: host }), ...(ca === undefined ? {} : { ca }), rejectUnauthorized: true, minVersion: 'TLSv1.2' });
}
function opened(socket: Socket, event: 'connect' | 'secureConnect', ms: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const over = (error?: SmtpError): void => {
      clearTimeout(timer);
      socket.off('error', onError).off('close', onClose).off(event, onOpen);
      if (error) { socket.destroy(); reject(error); } else resolve();
    };
    const timer = setTimeout(() => { over(new SmtpError('tooSlow')); }, ms);
    const onOpen = (): void => { over(); };
    const onError = (error: NodeJS.ErrnoException): void => { over(new SmtpError(whyNotOpen(error, event === 'secureConnect'))); };
    const onClose = (): void => { over(new SmtpError(event === 'secureConnect' ? 'noEncryption' : 'cannotConnect')); };
    socket.on('error', onError).on('close', onClose).on(event, onOpen);
  });
}
function whyNotOpen({ code = '' }: NodeJS.ErrnoException, isSecure: boolean): MailProblem {
  if (/CERT|UNABLE_TO|SELF_SIGNED|HOSTNAME|INVALID_CA|PATH_LENGTH|INVALID_PURPOSE/.test(code)) return 'certificateRefused';
  return isSecure && /SSL|TLS|EPROTO|ECONNRESET/.test(code) ? 'noEncryption' : 'cannotConnect';
}
const isThisComputer = (address: string | undefined): boolean => address !== undefined && (address === '::1' || /^(::ffff:)?127\./.test(address));
