import { isIP } from 'node:net';
import type { BlockList } from 'node:net';
import type { Network, NetworkAnswer } from '@sharetable/shared';
import { fingerprintOf, isValidAt, makeServerCertificate, validUntil } from './certificates.ts';
import type { ServerCertificate } from './certificates.ts';
import type { Hosts } from './hosts.ts';
import { joinLinkOf } from './join.ts';
import { networkNow, networkOf, networksOf } from './settings.ts';
import type { NetworkContext } from './settings.ts';

/** What a listening server has to do for the door. `src/app/secondServer.ts` makes one. */
interface OpenDoor { useCertificate(certificate: Pick<ServerCertificate, 'cert' | 'key'>): void; close(): Promise<void> }
type DoorOptions =
  /** Listens for every device in the network. */
  | { kind: 'certificate'; port: number; certificate: Pick<ServerCertificate, 'cert' | 'key'>; /** What other devices install, as PEM. */ authority: string }
  /** `isProxy` null: only programs on this computer can connect. */
  | { kind: 'proxy'; port: number; isProxy: ((address: string) => boolean) | null; /** Whether another program in front has this address. */ isBefore(address: string): boolean };
/** `allowed`: under which names requests are answered. The list changes while the door is open. */
export type Open = (options: DoorOptions, allowed: readonly string[]) => Promise<OpenDoor>;

interface DoorContext extends NetworkContext { hosts: () => Hosts; open: Open; /** After each look at the settings and the network. */ onSettled?: (answer: NetworkAnswer) => void; onError: (error: unknown) => void }

/** Clocks are set by some minutes all the time. A certificate counts from a day before it was made. */
const CLOCK_MS = 3_600_000;

/** The way in for everybody who isn't at this computer: a second server beside the one for this computer, open only while the settings say so. */
export class NetworkDoor {
  readonly #context: DoorContext;
  readonly #allowed: string[] = [];
  #open: OpenDoor | null = null;
  /** The door as it was opened, to see whether something else is wanted. */ #openedFor = '';
  #certificate: { hosts: string; madeAt: number; half: number } | null = null;
  #addresses: string[] = [];
  #problem: NetworkAnswer['problem'] = null;
  /** The door that the last problem is about, also if it never opened. */ #triedFor = '';
  #work: Promise<void> = Promise.resolve();
  #isClosed = false;
  constructor(context: DoorContext) { this.#context = context; }

  get answer(): NetworkAnswer {
    const { stored: { door, authority } } = networkNow(this.#context);
    // Right after a change nobody knows yet how the new door does. What was true for the one before says nothing about it.
    const isTried = this.#triedFor === doorKey(door, authority);
    const answer = {
      network: door, addresses: isTried || door.kind === 'off' ? [...this.#addresses] : [], problem: isTried ? this.#problem : null,
      authority: authority && { certificate: authority.certificate, fingerprint: fingerprintOf(authority.certificate), validUntil: validUntil(authority.certificate) },
    };
    return { ...answer, joinLink: joinLinkOf(answer, null) };
  }
  /** The address for links in mails. null: only this computer. */
  get address(): string | null { return this.#addresses[0] ?? null; }

  /** Brings the door in line with the settings and with the network the computer is in now. One at a time. */
  refresh(): Promise<void> {
    this.#work = this.#work.then(() => (this.#isClosed ? undefined : this.#refresh())).catch((error: unknown) => {
      this.#problem = (error as { code?: string }).code === 'EADDRINUSE' ? 'portUsed' : 'notOpened';
      this.#addresses = [];
      this.#context.onError(error);
    }).then(() => { if (!this.#isClosed) this.#context.onSettled?.(this.answer); }).catch(this.#context.onError);
    return this.#work;
  }
  async close(): Promise<void> { this.#isClosed = true; await this.#work; await this.#shut(); }

  async #refresh(): Promise<void> {
    const { stored, authority } = networkNow(this.#context);
    const { door } = stored;
    const wanted = doorKey(door, authority);
    if (this.#triedFor !== wanted) this.#problem = null;
    this.#triedFor = wanted;
    if (this.#open && this.#openedFor !== wanted) await this.#shut();
    if (door.kind === 'off') { this.#problem = null; return; }
    if (door.kind === 'proxy') {
      this.#show([new URL(door.address).host], [door.address]);
      if (!this.#open) {
        const isProxy = door.from === null ? null : checkOf(networkOf(door.from));
        this.#open = await this.#context.open({ kind: 'proxy', port: door.port, isProxy, isBefore: door.before === null ? () => false : checkOf(networksOf(door.before)) }, this.#allowed);
      }
    } else if (authority) await this.#withCertificate(door, authority, stored.authority?.names ?? []);
    this.#openedFor = wanted;
    if (door.kind === 'proxy' || !authority) { this.#problem = null; return; }
    this.#problem = !isValidAt(authority.certificate, this.#context.accounts.clock()) ? 'notValid' : this.#hosts(stored.authority?.names ?? []).isChanged ? 'changed' : null;
  }

  async #withCertificate({ port }: Extract<Network, { kind: 'certificate' }>, authority: Parameters<typeof makeServerCertificate>[0], signable: readonly string[]): Promise<void> {
    const { all } = this.#hosts(signable);
    const now = this.#context.accounts.clock();
    const hosts = all.join(' ');
    // Before it was made: the clock was ahead then, and the certificate would count only from that day on.
    if (!this.#open || this.#certificate?.hosts !== hosts || now.getTime() > this.#certificate.half || now.getTime() < this.#certificate.madeAt - CLOCK_MS) {
      const made = makeServerCertificate(authority, all, now);
      if (this.#open) this.#open.useCertificate(made);
      else this.#open = await this.#context.open({ kind: 'certificate', port, certificate: made, authority: authority.certificate }, this.#allowed);
      this.#certificate = { hosts, madeAt: now.getTime(), half: (now.getTime() + made.validUntil.getTime()) / 2 };
    }
    const named = all.map((host) => `${host}${port === 443 ? '' : `:${port}`}`);
    this.#show(named, named.filter((host) => !host.startsWith('localhost')).map((host) => `https://${host}`));
  }
  /** Only names the authority was made for: no device would believe another one. */
  #hosts(signable: readonly string[]): { all: string[]; isChanged: boolean } {
    const { names, addresses } = this.#context.hosts();
    const usable = names.filter((name) => signable.includes(name));
    return { all: [...usable, ...addresses], isChanged: usable.length < names.length };
  }
  #show(allowed: string[], addresses: string[]): void { this.#allowed.splice(0, Infinity, ...allowed); this.#addresses = addresses; }
  async #shut(): Promise<void> {
    const open = this.#open;
    this.#open = null;
    this.#certificate = null;
    this.#show([], []);
    await open?.close();
  }
}

const doorKey = (door: Network, authority: { certificate: string } | null): string => JSON.stringify([door, authority?.certificate]);
function checkOf(list: BlockList): (address: string) => boolean {
  return (address) => { const plain = address.replace(/^::ffff:(?=[\d.]+$)/, ''); return isIP(plain) !== 0 && list.check(plain, plain.includes(':') ? 'ipv6' : 'ipv4'); };
}
