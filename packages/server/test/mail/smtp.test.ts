import { describe, expect, it } from 'vitest';
import type { MailEncryption } from '@sharetable/shared';
import { composeMail } from '../../src/mail/message.ts';
import { sendSmtp } from '../../src/mail/smtp.ts';
import type { SmtpOptions, SmtpServer } from '../../src/mail/smtp.ts';
import { certificateFor } from './certificate.ts';
import { decodeWords, fakeServer } from './fakeServer.ts';
import type { FakeOptions } from './fakeServer.ts';

const good = { address: certificateFor('127.0.0.1'), name: certificateFor('localhost') };
const from = { address: 'tables@example.com', name: 'Tables' };
const mail = (more: Partial<Parameters<typeof composeMail>[0]> = {}) => composeMail({ id: 'maiX', from, to: { address: 'ben@example.com', name: 'Ben' }, subject: 'Hello', text: 'One\n.\n..two\n', at: new Date('2026-12-25T10:00:00Z'), ...more });
async function send(options: FakeOptions, encryption: MailEncryption, more: Partial<SmtpServer> & SmtpOptions & { message?: string; to?: string; sender?: string } = {}) {
  const fake = await fakeServer(options);
  const { ca, connectMs, replyMs, totalMs, takenMs, signal, message = mail(), to = 'ben@example.com', sender = from.address, ...server } = more;
  const limits = Object.fromEntries(Object.entries({ ca, connectMs, replyMs, totalMs, takenMs, signal }).filter(([, value]) => value !== undefined)) as SmtpOptions;
  const result = await sendSmtp({ host: '127.0.0.1', port: fake.port, encryption, user: 'sender', password: 'invented-Words-17', ...server }, { from: sender, to, message }, limits).then(() => 'sent', (error) => error);
  return { fake, result };
}
const refused = (problem: string, code: number | null = null, isFinal = false) => expect.objectContaining({ name: 'SmtpError', problem, code, isFinal });

describe('a mail', () => {
  it('goes out encrypted from the first byte', async () => {
    const { fake, result } = await send({ certificate: good.address, tls: true }, 'tls', { ca: good.address.cert });
    expect(result).toBe('sent');
    expect(fake.taken).toMatchObject([{ from: 'tables@example.com', to: 'ben@example.com', subject: 'Hello', text: 'One\r\n.\r\n..two\r\n' }]);
  });
  it('goes out with STARTTLS, and nothing but the greeting is said before', async () => {
    const { fake, result } = await send({ certificate: good.name }, 'startTls', { ca: good.name.cert, host: 'localhost' });
    expect(result).toBe('sent');
    expect(fake.commands.filter((line) => !line.startsWith('secure ')).map((line) => line.split(' ')[0])).toEqual(['EHLO', 'STARTTLS']);
    expect(fake.commands.some((line) => line.startsWith('secure AUTH PLAIN'))).toBe(true);
    expect(fake.taken).toHaveLength(1);
  });
  it('signs in with LOGIN if there is no PLAIN, also with letters outside of ASCII, and without a user not at all', async () => {
    expect((await send({ abilities: ['AUTH LOGIN'], password: 'schlüssel-Übung' }, 'none', { password: 'schlüssel-Übung' })).result).toBe('sent');
    expect((await send({ password: 'schlüssel-Übung' }, 'none', { password: 'schlüssel-Übung' })).result).toBe('sent');
    const { fake, result } = await send({}, 'none', { user: null, password: null });
    expect([result, fake.commands.some((line) => line.startsWith('AUTH'))]).toEqual(['sent', false]);
    expect((await send({ abilities: ['AUTH GSSAPI'] }, 'none')).result).toEqual(refused('signInRefused'));
  });
  it('keeps lines that begin with a dot', async () => {
    const { fake } = await send({}, 'none', { message: 'Subject: x\r\n\r\n.\r\n.\nRCPT TO:<eve@example.com>\r\n..' });
    expect(fake.taken.map(({ data }) => data)).toEqual(['Subject: x\r\n\r\n.\r\n.\r\nRCPT TO:<eve@example.com>\r\n..']);
    expect(fake.commands.filter((line) => line.startsWith('RCPT'))).toHaveLength(1);
  });
});

describe('without a safe connection nothing is sent', () => {
  it('certificates that nobody knows, for another name, or that are over are refused', async () => {
    const [other, over] = [certificateFor('mail.example.com'), certificateFor('127.0.0.1', { days: -1 })];
    for (const [certificate, ca] of [[good.address, undefined], [other, other.cert], [over, over.cert]] as const) {
      for (const tls of [true, false]) {
        const { fake, result } = await send({ certificate, tls }, tls ? 'tls' : 'startTls', ca ? { ca } : {});
        expect(result).toEqual(refused('certificateRefused'));
        expect(fake.commands.filter((line) => /AUTH|MAIL/.test(line))).toEqual([]);
      }
    }
  });
  it('a server without STARTTLS, or that refuses it, gets no password', async () => {
    for (const [abilities, answers] of [[['AUTH PLAIN'], {}], [['STARTTLS', 'AUTH PLAIN'], { STARTTLS: '454 Not now' }]] as const) {
      const { fake, result } = await send({ abilities: [...abilities], answers, certificate: good.address }, 'startTls', { ca: good.address.cert });
      expect(result).toMatchObject({ problem: 'noEncryption' });
      expect(fake.commands.some((line) => line.includes('AUTH'))).toBe(false);
    }
  });
  it('words that somebody slips in before the encryption are not taken for the words of the server', async () => {
    const { result } = await send({ certificate: good.address, answers: { STARTTLS: '220 Go ahead\r\n250 AUTH PLAIN' } }, 'startTls', { ca: good.address.cert });
    expect(result).toEqual(refused('noEncryption'));
  });
  it('"none" is only possible to this computer', async () => {
    for (const host of ['mail.example.com', '192.168.1.5', '127.0.0.1.example.com']) {
      const { fake, result } = await send({}, 'none', { host });
      expect([result, fake.connections]).toEqual([refused('noEncryption'), 0]);
    }
  });
  it('a server that speaks no TLS at all', async () => {
    expect((await send({}, 'tls', { ca: good.address.cert })).result).toMatchObject({ problem: 'noEncryption' });
  });
});

describe('a mail server that does not play along', () => {
  it('hangs at any point: it ends after the time limit, and the connection is closed', async () => {
    for (const word of ['greeting', 'EHLO', 'sign in', 'MAIL', 'RCPT', 'DATA', 'end']) {
      const start = performance.now();
      const { fake, result } = await send({ answers: { [word]: null } }, 'none', { replyMs: 60, takenMs: 80 });
      expect(result, word).toEqual(refused(word === 'end' ? 'unconfirmed' : 'tooSlow'));
      expect(performance.now() - start).toBeLessThan(2000);
      await expect.poll(() => fake.sockets.size).toBe(0);
    }
  });
  it('hangs in the handshake, or answers so slowly that all together takes too long', async () => {
    expect((await send({ answers: { greeting: null } }, 'tls', { connectMs: 60 })).result).toEqual(refused('tooSlow'));
    expect((await send({ answers: { EHLO: null } }, 'none', { totalMs: 60 })).result).toEqual(refused('tooSlow'));
  });
  it('may take its time once it has the whole mail: neither the limit of a reply nor that of everything together counts then', async () => {
    const fake = await fakeServer({ answers: { end: null } });
    const sending = sendSmtp({ host: '127.0.0.1', port: fake.port, encryption: 'none', user: null, password: null }, { from: from.address, to: 'ben@example.com', message: mail() }, { replyMs: 150, totalMs: 300 });
    await new Promise((resolve) => { setTimeout(resolve, 600); });
    for (const socket of fake.sockets) socket.write('250 Taken\r\n');
    await expect(sending).resolves.toBeUndefined();
  });
  it('gets the whole mail and is gone, says nonsense, or is left: nobody knows whether it arrives', async () => {
    const got = async (then: (fake: Awaited<ReturnType<typeof fakeServer>>, stop: AbortController) => void) => {
      const [fake, stop] = [await fakeServer({ answers: { end: null } }), new AbortController()];
      const sending = sendSmtp({ host: '127.0.0.1', port: fake.port, encryption: 'none', user: null, password: null }, { from: from.address, to: 'ben@example.com', message: mail() }, { signal: stop.signal }).catch((error: unknown) => error);
      await expect.poll(() => fake.commands.at(-1)).toBe('DATA');
      await new Promise((resolve) => { setTimeout(resolve, 60); });
      then(fake, stop);
      return sending;
    };
    expect(await got((fake) => { for (const socket of fake.sockets) socket.destroy(); })).toEqual(refused('unconfirmed'));
    expect(await got((fake) => { for (const socket of fake.sockets) socket.write('What?\r\n'); })).toEqual(refused('unconfirmed'));
    expect(await got((_, stop) => { stop.abort(); })).toEqual(refused('unconfirmed'));
  });
  it('is not there', async () => {
    expect((await send({}, 'none', { port: 1 })).result).toEqual(refused('cannotConnect'));
  });
  it('says no: the reason and its number are kept, its words are not', async () => {
    const cases = [['sign in', '535 no', 'signInRefused', false], ['MAIL', '553 no', 'senderRefused', false], ['RCPT', '550 ben@example.com unknown', 'recipientRefused', true], ['RCPT', '450 later', 'recipientRefused', false],
      ['end', '554 spam', 'contentRefused', true], ['end', '451 later', 'contentRefused', false], ['greeting', '554 go away', 'cannotConnect', false]] as const;
    for (const [word, answer, problem, isFinal] of cases) {
      const { result } = await send({ answers: { [word]: answer } }, 'none');
      expect(result, word).toEqual(refused(problem, Number(answer.slice(0, 3)), isFinal));
      expect(String(result)).not.toContain('ben@');
    }
  });
  it('talks nonsense or without end', async () => {
    expect((await send({ answers: { greeting: 'HTTP/1.1 400 Bad Request' } }, 'none')).result).toEqual(refused('notUnderstood'));
    expect((await send({ answers: { EHLO: `250-${'x'.repeat(70_000)}` } }, 'none')).result).toEqual(refused('notUnderstood'));
  });
  it('can be left at any time', async () => {
    const stop = new AbortController();
    setTimeout(() => { stop.abort(); }, 30);
    expect((await send({ answers: { MAIL: null } }, 'none', { signal: stop.signal })).result).toEqual(refused('stopped'));
    expect((await send({}, 'none', { signal: AbortSignal.abort() })).fake.connections).toBe(0);
  });
});

describe('nothing from a person becomes a command or a header', () => {
  const BREAKS = ['\r\n', '\n', '\r', '\u2028', '\u0085', '\0'];
  it('addresses with line breaks or brackets never reach the server', async () => {
    for (const bad of ['ben@example.com>\r\nRCPT TO:<eve@example.com', 'ben@example.com\n', 'a b@example.com', 'ben@exämple.com', '']) {
      const [one, two] = [await send({}, 'none', { to: bad }), await send({}, 'none', { sender: bad })];
      expect([one.result, two.result, one.fake.connections + two.fake.connections]).toEqual([refused('recipientRefused', 553, true), refused('senderRefused'), 0]);
    }
  });
  it('names and subjects with line breaks stay in their line', () => {
    for (const mark of BREAKS) {
      const evil = `Ben${mark}Bcc: eve@example.com${mark}${mark}Text`;
      const [head = ''] = mail({ from: { ...from, name: evil }, to: { address: 'ben@example.com', name: evil }, subject: evil }).split('\r\n\r\n');
      const names = head.replace(/\r\n /g, ' ').split('\r\n').map((line) => /^[\w-]+(?=: )/.exec(line)?.[0]);
      expect(names).toEqual(['From', 'To', 'Subject', 'Date', 'Message-ID', 'Auto-Submitted', 'X-Auto-Response-Suppress', 'MIME-Version', 'Content-Type', 'Content-Transfer-Encoding']);
      expect(head).toMatch(/^[\x20-\x7e\r\n]*$/);
      expect(head).not.toMatch(/(?<!\r)\n|\r(?!\n)/);
    }
  });
  it('names with quotes, brackets and other scripts arrive as they are', () => {
    for (const name of ['O"Hara, <eve@example.com>', 'Zoë Müller', '山田太郎'.repeat(12), '👩‍👩‍👧 family '.repeat(6).trim(), '=?utf-8?B?QUFB?=']) {
      const text = mail({ to: { address: 'ben@example.com', name }, subject: name });
      const [to = '', subject = ''] = [/^To: (.*(?:\r\n .*)*) <ben@example\.com>/m.exec(text)?.[1], /^Subject: (.*(?:\r\n .*)*)/m.exec(text)?.[1]];
      expect([decodeWords(to), decodeWords(subject)]).toEqual([name, name]);
      for (const word of text.match(/=\?utf-8\?B\?[^?]*\?=/g) ?? []) expect(word.length).toBeLessThanOrEqual(75);
    }
    expect(mail()).toContain('To: Ben <ben@example.com>\r\nSubject: Hello\r\nDate: Fri, 25 Dec 2026 10:00:00 +0000\r\nMessage-ID: <maiX@example.com>');
  });
  it('a long text in any script arrives whole, in short lines', () => {
    const text = 'Grüße 🌍\n'.repeat(500);
    const [, body = ''] = mail({ text }).split('\r\n\r\n');
    expect(Math.max(...body.split('\r\n').map((line) => line.length))).toBeLessThanOrEqual(76);
    expect(Buffer.from(body, 'base64').toString('utf8')).toBe(text.replaceAll('\n', '\r\n'));
  });
});
