import { t, tCount } from '@sharetable/shared';
import type { BaserowLook, BodyInput } from '@sharetable/shared';

type Login = BodyInput<'lookAtBaserow'>['login'];
type LoginKind = Login['kind'];
/** Everything that was entered at the first step. Both kinds stay, so that nobody loses one by looking at the other. */
export interface Entered { address: string; kind: LoginKind; token: string; email: string; password: string }
export const NOTHING_ENTERED: Entered = { address: '', kind: 'password', token: '', email: '', password: '' };

export const LOGINS: readonly { kind: LoginKind; title: string; text: string }[] = [
  { kind: 'password', title: t('Sign in with email and password'), text: t('Brings tables, rows, files and views, and says who people are. It doesn’t work if the account has a second factor.') },
  {
    kind: 'token', title: t('Use a database token'),
    text: t('Brings tables, rows and files. Views stay behind, and people come along as names only. Make one in Baserow in the settings of your account, under “Database tokens”, with the right to read.'),
  },
];
/** Only the kind that was chosen is sent. */
export const loginOf = ({ kind, token, email, password }: Entered): Login => (kind === 'token' ? { kind, token: token.trim() } : { kind, email: email.trim(), password });

export type Missing = Partial<Record<'address' | 'token' | 'email' | 'password', string>>;
/** What is missing at the first step, beside the field where it is missing. */
export function missingIn({ address, kind, token, email, password }: Entered): Missing {
  return {
    ...(address.trim() ? {} : { address: t('Enter the address that you open Baserow with.') }),
    ...(kind === 'token' && !/^[\x21-\x7e]+$/.test(token.trim()) ? { token: token.trim() ? t('This is not a token. It is one word without spaces.') : t('Paste the token here.') } : {}),
    ...(kind === 'password' && !email.trim() ? { email: t('Enter the email address of your account there.') } : {}),
    ...(kind === 'password' && !password ? { password: t('Enter the password of your account there.') } : {}),
  };
}

type Database = BaserowLook['databases'][number];
export function databaseText({ name, workspace, tables }: Database): string {
  const called = name || t('Without a name');
  return workspace ? tCount(tables, '{name} in {workspace} ({count} table)', '{name} in {workspace} ({count} tables)', { name: called, workspace })
    : tCount(tables, '{name} ({count} table)', '{name} ({count} tables)', { name: called });
}

/** Yes or no for each server. One that nobody has answered for is missing. */
export type HostAnswers = Readonly<Record<string, boolean>>;
export const unanswered = (hosts: readonly string[], answers: HostAnswers): string[] => hosts.filter((host) => answers[host] === undefined);
/** Only those that were named now, whatever was agreed to before. */
export const agreedHosts = (hosts: readonly string[], answers: HostAnswers): string[] => hosts.filter((host) => answers[host] === true);
