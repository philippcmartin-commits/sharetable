import type { Socket } from 'node:net';
import type { MailProblem } from '@sharetable/shared';

/** Why a mail server didn't take a mail. Its own words are left out on purpose: they can repeat an address or a text. */
export class SmtpError extends Error {
  readonly problem: MailProblem;
  readonly code: number | null;
  constructor(problem: MailProblem, code: number | null = null) { super(`${problem}${code === null ? '' : ` (${code})`}`); this.name = 'SmtpError'; this.problem = problem; this.code = code; }
  /** 5xx for this one mail: another try would end the same. Everything about the server itself can be repaired by an admin. */
  get isFinal(): boolean { return (this.problem === 'recipientRefused' || this.problem === 'contentRefused') && (this.code ?? 0) >= 500; }
  /** The next mail would fare the same. */
  get isAboutServer(): boolean { return this.problem !== 'recipientRefused' && this.problem !== 'contentRefused'; }
}

export interface SmtpReply { code: number; lines: string[] }
/** No honest server says that much before the end of a reply. */
const LONGEST_REPLY = 64 * 1024;

/** Says a line to a server and waits for its reply, on one connection. Whatever goes wrong with the connection ends the wait. */
export class SmtpTalk {
  readonly #replyMs: number;
  #socket: Socket;
  #heard = '';
  #lines: string[] = [];
  readonly #replies: SmtpReply[] = [];
  #waiting: { resolve(reply: SmtpReply): void; reject(error: SmtpError): void } | null = null;
  #broken: SmtpError | null = null;
  readonly #onData = (data: Buffer): void => { this.#hear(data.toString('latin1')); };
  readonly #onError = (): void => { this.fail(new SmtpError('cannotConnect')); };
  readonly #onClose = (): void => { this.fail(new SmtpError('cannotConnect')); };

  constructor(socket: Socket, replyMs: number) { this.#replyMs = replyMs; this.#socket = socket; this.#listen(socket); }

  /** Goes on over the encrypted connection. Nothing that was said before counts any more: somebody in between could have added it. */
  switchTo(socket: Socket): void { this.#forget(); this.#socket = socket; this.#listen(socket); }
  /** Stops listening, so the encryption can begin. Something after the last reply came unencrypted and would be taken for encrypted. */
  pause(): void {
    this.#socket.off('data', this.#onData).off('error', this.#onError).off('close', this.#onClose);
    if (this.#heard !== '' || this.#lines.length > 0 || this.#replies.length > 0) throw new SmtpError('noEncryption');
  }
  /** Nothing more can be said. */ get isBroken(): boolean { return this.#broken !== null; }
  fail(error: SmtpError): void {
    this.#broken ??= error;
    this.#waiting?.reject(this.#broken);
    this.#waiting = null;
    this.#socket.destroy();
  }
  /** The reply to `line`, or the next one if there is nothing to say. */
  async ask(line: string | null, ms = this.#replyMs): Promise<SmtpReply> {
    if (line !== null && !this.#broken) this.#socket.write(`${line}\r\n`);
    const ready = this.#replies.shift();
    if (ready) return ready;
    if (this.#broken) throw this.#broken;
    const timer = setTimeout(() => { this.fail(new SmtpError('tooSlow')); }, ms);
    try { return await new Promise((resolve, reject) => { this.#waiting = { resolve, reject }; }); } finally { clearTimeout(timer); }
  }
  /** Says goodbye without waiting for it. The mail is taken by then. */
  end(): void {
    const socket = this.#socket;
    socket.off('error', this.#onError).off('close', this.#onClose);
    socket.end('QUIT\r\n');
    setTimeout(() => { socket.destroy(); }, 1000).unref();
  }

  #listen(socket: Socket): void { socket.on('data', this.#onData).on('error', this.#onError).on('close', this.#onClose); }
  #forget(): void { this.#heard = ''; this.#lines = []; this.#replies.length = 0; }
  #hear(text: string): void {
    this.#heard += text;
    for (let end = this.#heard.indexOf('\n'); end >= 0; end = this.#heard.indexOf('\n')) {
      const line = this.#heard.slice(0, end).replace(/\r$/, '');
      this.#heard = this.#heard.slice(end + 1);
      const [, code, sign, words = ''] = /^(\d{3})(?:([ -])(.*))?$/.exec(line) ?? [];
      if (code === undefined) { this.fail(new SmtpError('notUnderstood')); return; }
      this.#lines.push(words);
      if (sign === '-') continue;
      const reply = { code: Number(code), lines: this.#lines };
      this.#lines = [];
      if (this.#waiting) { this.#waiting.resolve(reply); this.#waiting = null; } else this.#replies.push(reply);
    }
    if (this.#heard.length + this.#lines.reduce((sum, line) => sum + line.length + 1, 0) > LONGEST_REPLY || this.#replies.length > 20) this.fail(new SmtpError('notUnderstood'));
  }
}
