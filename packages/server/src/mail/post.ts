import { AppError } from '@sharetable/shared';
import type { Id, NetworkAnswer, TestMailAnswer } from '@sharetable/shared';
import type { UserActor, Caller } from '../accounts/context.ts';
import { languageOfPerson } from '../accounts/language.ts';
import { requirePermission } from '../accounts/permissions.ts';
import type { GateOf } from '../data/notifications/tell.ts';
import { collectMails, logTest, nextMail, saveResult } from '../data/mail/outbox.ts';
import type { AutomationMail, MailResult, NewsMail, WaitingMail } from '../data/mail/outbox.ts';
import { markHanded } from '../data/mail/stepMails.ts';
import { addressOf } from '../data/mail/stepReceivers.ts';
import { restorePause } from '../data/backups/installation.ts';
import { warningsInMail } from '../data/backups/warnings.ts';
import { messagesFor, noticesInMail } from '../data/notifications/inbox.ts';
import type { RecordStore } from '../data/records/store.ts';
import { inLanguage } from '../language/inLanguage.ts';
import { letterOf } from './linkLetter.ts';
import { markedHtml, markedText } from './marked.ts';
import { composeMail } from './message.ts';
import { mailServerNow } from './server.ts';
import type { MailContext } from './server.ts';
import { sendSmtp } from './smtp.ts';
import type { SmtpOptions } from './smtp.ts';
import { SmtpError } from './smtpTalk.ts';
import { nameInMail, notificationMail, testMail, warningMail } from './wording.ts';

interface PostParts extends MailContext {
  store: RecordStore;
  /** What the recipient sees now. */ gateOf: GateOf;
  /** Whether automations of the base may send emails that this person answers for, now. */ maySend(userId: Id<'user'>, baseId: Id<'base'>): boolean;
  /** Where this server is reached, for links, unless an admin has entered another address. */ address(): string;
  /** How others come here now. */ network(): NetworkAnswer;
  /** For the daily mail of whoever has chosen no time zone, and for times in mails. */ serverZone: string;
  /** For a round that nobody waits for. */ onError(error: unknown): void;
  smtp?: SmtpOptions;
}
/** Most mails of one round. The next one follows soon. */
const PER_ROUND = 200;
type Server = NonNullable<ReturnType<typeof mailServerNow>>;
type Address = { address: string; name: string };
interface Letter {
  to: Address; subject: string; text: string; takeBack?(): void;
  /** Only of an automation: what is the same for all who get it. */ head?: Omit<Parameters<typeof composeMail>[0], 'at' | 'subject' | 'text'>;
}
/** An admin waits for the answer. */
const TEST_LIMITS = { connectMs: 8000, replyMs: 10_000, totalMs: 20_000, takenMs: 10_000 };

/**
 * Sends the mails. A round first writes down what is due, then sends one mail after the other: every transaction is over before the network is
 * asked, and rounds run beside everything else, so a mail server that hangs only holds up other mails.
 */
export class Post {
  readonly #parts: PostParts;
  readonly #stop = new AbortController();
  #isTesting = false;
  #running: Promise<void> | null = null;
  #isAskedAgain = false;
  constructor(parts: PostParts) { this.#parts = parts; }

  /** Ends what is being sent. That mail stays in line and goes out after the next start. Resolves when nothing here uses the database any more. */
  async close(): Promise<void> { this.#stop.abort(); await this.#running?.catch(() => {}); }

  /** Two never run at the same time, or a mail would go out twice. Whoever asks during one gets another one after it. */
  round(): Promise<void> {
    if (this.#running) this.#isAskedAgain = true;
    return this.#running ??= this.#rounds().finally(() => { this.#running = null; });
  }
  /** Somebody waits for a mail with a link: not only with the next round. For work that a request has set off, after its answer. */
  hurry(): void { this.#parts.accounts.data.alone(() => { setImmediate(() => { this.round().catch(this.#parts.onError); }); }); }
  async #rounds(): Promise<void> {
    do { this.#isAskedAgain = false; await this.#oneRound(); } while (this.#isAskedAgain && !this.#stop.signal.aborted);
  }
  async #oneRound(): Promise<void> {
    const { store, serverZone } = this.#parts;
    // The original of a copy that was restored may still be sending the same mails.
    if (this.#stop.signal.aborted || !mailServerNow(this.#parts) || restorePause(store.db)) return;
    collectMails(store.db, { nowMs: store.nowMs, serverZone });
    // One piece of news for each person in turn, so nobody waits for the many mails of somebody else. Links go before all of them.
    const served = new Set<string>();
    for (let count = 0; count < PER_ROUND; count += 1) {
      let mail = nextMail(store.db, store.nowMs, served);
      if (!mail && served.size > 0) { served.clear(); mail = nextMail(store.db, store.nowMs, served); }
      // Asked anew each time: an admin can enter another server or turn mails off meanwhile.
      const now = mail && mailServerNow(this.#parts);
      if (!mail || !now) return;
      if (mail.kind === 'step') served.add(mail.turn); else if ('to' in mail) served.add(mail.userId);
      const { result, isOver } = await this.#send(mail, now);
      if (result) saveResult(store.db, mail, result, store.nowMs);
      if (isOver) return;
    }
  }

  /** `isOver`: the next mail would fare the same. `result` null: nothing is known, so nothing is written. */
  async #send(mail: WaitingMail, { about, smtp }: Server): Promise<{ result: MailResult | null; isOver: boolean }> {
    const { store, accounts, serverZone, network } = this.#parts;
    const letter: Letter | null = mail.kind === 'step' ? this.#fromAutomation(mail, about) : 'to' in mail ? this.#newsFor(mail, about) : letterOf({ accounts, zone: serverZone, place: about.sender.name, network }, mail);
    if (!letter) return { result: { state: 'skipped' }, isOver: false };
    const { to, subject, text, takeBack, head } = letter;
    const message = composeMail({ id: mail.id, from: about.sender, to, ...head, at: new Date(store.nowMs), subject, text });
    const onHandOver = mail.kind === 'step' ? { onHandOver: () => { markHanded(store.db, store.nowMs, mail.id); } } : {};
    try {
      await sendSmtp(smtp, { from: about.sender.address, to: to.address, message }, { ...this.#parts.smtp, ...onHandOver, signal: this.#stop.signal });
      return { result: { state: 'sent' }, isOver: false };
    } catch (error) {
      if (!(error instanceof SmtpError)) throw error;
      if (error.problem === 'unconfirmed') return { result: { state: 'unknown' }, isOver: true };
      // When we stop, the database may close at any moment. The next try makes another link anyway.
      if (error.problem === 'stopped') return { result: null, isOver: true };
      takeBack?.();
      return { result: { state: 'refused', problem: error.problem, code: error.code, isFinal: error.isFinal }, isOver: error.isAboutServer };
    }
  }

  /** null: nothing is left to tell, or they don't want it any more. */
  #newsFor({ id, kind, userId, to }: NewsMail, { appAddress, allowText }: Server['about']): Letter | null {
    const { store, accounts, gateOf, address } = this.#parts;
    if (!to) return null;
    const [gate, warnings] = [gateOf(userId), warningsInMail(store.db, id)];
    const [records, messages] = [noticesInMail(store, gate, userId, id), messagesFor(store, gate, userId, id)];
    if (records.length + messages.length + warnings.length === 0) return null;
    const app = appAddress ?? address();
    return { to, ...inLanguage(languageOfPerson(accounts, userId), () => (warnings.length > 0 ? warningMail(warnings, app) : notificationMail(records, messages, kind, { app, allowText }))) };
  }

  /** null: the account of this person was closed, or whoever published the automation lost the right meanwhile. All receivers see the same head, and the sender is always the address that an admin entered. */
  #fromAutomation({ stepMailId, by, baseId, receiver, receivers, letter }: AutomationMail, { sender }: Server['about']): Letter | null {
    const { store: { db }, maySend } = this.#parts;
    if (by !== null && !maySend(by, baseId)) return null;
    const all = (list: typeof receivers.to): Address[] => list.flatMap((one) => addressOf(db, one) ?? []);
    const one = [...receivers.to, ...receivers.cc][receiver];
    const to = one && addressOf(db, one);
    if (!to) return null;
    const replyTo = receivers.replyTo && addressOf(db, receivers.replyTo);
    return {
      to, subject: letter.subject, text: markedText(letter.body),
      head: { id: stepMailId, from: { address: sender.address, name: nameInMail(letter.senderName) }, to: all(receivers.to), cc: all(receivers.cc), replyTo, html: markedHtml(letter.body) },
    };
  }

  /** To the address of whoever asks, and to nobody else. */
  async test(caller: Caller & { actor: UserActor }): Promise<TestMailAnswer> {
    const { store, accounts, address } = this.#parts;
    requirePermission(accounts, caller, 'settings.manage');
    const server = mailServerNow(this.#parts);
    const user = accounts.data.users.byId(caller.actor.userId);
    if (!server || !user) throw new AppError('conflict', 'Enter a mail server first');
    if (this.#isTesting) throw new AppError('alreadyRunning', 'Another test is still running');
    this.#isTesting = true;
    try {
      const { sender, appAddress } = server.about;
      const message = composeMail({ id: `test${store.nowMs}`, from: sender, to: { address: user.email, name: user.name }, at: new Date(store.nowMs), ...testMail(appAddress ?? address()) });
      const failed = await sendSmtp(server.smtp, { from: sender.address, to: user.email, message }, { ...TEST_LIMITS, ...this.#parts.smtp, signal: this.#stop.signal })
        .then(() => null, (error: unknown) => { if (error instanceof SmtpError) return error; throw error; });
      const result = { problem: failed?.problem ?? null, code: failed?.code ?? null };
      logTest(store.db, user.id, result, store.nowMs);
      return { sent: failed === null, ...result };
    } finally { this.#isTesting = false; }
  }
}
