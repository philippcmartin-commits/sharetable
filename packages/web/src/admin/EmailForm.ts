import type { MailEncryption, MailServer, MailServerInput } from '@sharetable/shared';

/** What the form holds while it is edited. `port` stays text so it can be typed freely. */
export interface MailForm {
  host: string;
  port: string;
  encryption: MailEncryption;
  signIn: boolean;
  user: string;
  password: string;
  senderAddress: string;
  senderName: string;
  appAddress: string;
  allowText: boolean;
}

/** The port that usually belongs to each kind of encryption. */
const PROPOSED_PORTS: Record<MailEncryption, number> = { tls: 465, startTls: 587, none: 25 };

export const EMPTY_FORM: MailForm = {
  host: '',
  port: String(PROPOSED_PORTS.tls),
  encryption: 'tls',
  signIn: false,
  user: '',
  password: '',
  senderAddress: '',
  senderName: '',
  appAddress: '',
  allowText: false,
};

export const portFor = (encryption: MailEncryption): string => String(PROPOSED_PORTS[encryption]);

/** The new proposed port, unless a port of the person's own is in the field. */
export const portAfterEncryption = (previous: MailEncryption, next: MailEncryption, typed: string): string => {
  const clean = typed.trim();
  return clean === '' || clean === portFor(previous) ? portFor(next) : typed;
};

export const formOf = (server: MailServer | null): MailForm => (server === null ? EMPTY_FORM : {
  host: server.host,
  port: String(server.port),
  encryption: server.encryption,
  signIn: server.user !== null,
  user: server.user ?? '',
  password: '',
  senderAddress: server.sender.address,
  senderName: server.sender.name,
  appAddress: server.appAddress ?? '',
  allowText: server.allowText,
});

const hostOf = (form: MailForm): string => form.host.trim().toLowerCase();
const userOf = (form: MailForm): string | null => (form.signIn ? form.user.trim() : null);
const portOf = (form: MailForm): number => Number(form.port);
const purpose = (host: string, port: number, encryption: MailEncryption, user: string | null): string =>
  JSON.stringify([host, port, encryption, user]);

/** The stored password only fits the server it was entered for. */
export const passwordNeeded = (form: MailForm, server: MailServer | null): boolean => {
  if (!form.signIn) return false;
  if (server === null || !server.hasPassword) return true;
  return purpose(hostOf(form), portOf(form), form.encryption, userOf(form)) !==
    purpose(server.host, server.port, server.encryption, server.user);
};

/** What is sent to `setMailServer`. The password only when something was typed. */
export function mailInput(form: MailForm): MailServerInput {
  const password = form.signIn ? form.password : '';
  return {
    host: hostOf(form),
    port: portOf(form),
    encryption: form.encryption,
    user: userOf(form),
    ...(password === '' ? {} : { password }),
    sender: { address: form.senderAddress.trim(), name: form.senderName.trim() },
    allowText: form.allowText,
    appAddress: form.appAddress.trim() === '' ? null : form.appAddress.trim(),
  };
}

interface Comparable {
  host: string;
  port: number;
  encryption: MailEncryption;
  user: string | null;
  password: string;
  senderAddress: string;
  senderName: string;
  appAddress: string;
  allowText: boolean;
}

const storedOf = (server: MailServer | null): Comparable => (server === null ? {
  host: hostOf(EMPTY_FORM),
  port: portOf(EMPTY_FORM),
  encryption: EMPTY_FORM.encryption,
  user: userOf(EMPTY_FORM),
  password: '',
  senderAddress: '',
  senderName: '',
  appAddress: '',
  allowText: false,
} : {
  host: server.host,
  port: server.port,
  encryption: server.encryption,
  user: server.user,
  password: '',
  senderAddress: server.sender.address,
  senderName: server.sender.name,
  appAddress: server.appAddress ?? '',
  allowText: server.allowText,
});

/** Whether saving would change anything. */
export function hasChanges(form: MailForm, server: MailServer | null): boolean {
  const mine: Comparable = {
    host: hostOf(form),
    port: portOf(form),
    encryption: form.encryption,
    user: userOf(form),
    password: form.signIn ? form.password : '',
    senderAddress: form.senderAddress.trim(),
    senderName: form.senderName.trim(),
    appAddress: form.appAddress.trim(),
    allowText: form.allowText,
  };
  const stored = storedOf(server);
  return (Object.keys(mine) as (keyof Comparable)[]).some((key) => mine[key] !== stored[key]);
}
