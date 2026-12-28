import { describe, expect, it } from 'vitest';
import type { MailServer } from '@sharetable/shared';
import {
  EMPTY_FORM, formOf, hasChanges, mailInput, passwordNeeded, portAfterEncryption, portFor,
} from '../../src/admin/EmailForm.ts';

const SERVER: MailServer = {
  host: 'smtp.example.com',
  port: 587,
  encryption: 'startTls',
  user: 'mailer',
  sender: { address: 'news@example.com', name: 'ShareTable' },
  allowText: false,
  appAddress: 'https://tables.example.com',
  hasPassword: true,
};

describe('mail form', () => {
  it('starts empty with the TLS proposal and reads a stored server', () => {
    expect(formOf(null)).toEqual(EMPTY_FORM);
    expect(EMPTY_FORM.encryption).toBe('tls');
    expect(EMPTY_FORM.port).toBe('465');
    expect(formOf(SERVER)).toEqual({
      host: 'smtp.example.com',
      port: '587',
      encryption: 'startTls',
      signIn: true,
      user: 'mailer',
      password: '',
      senderAddress: 'news@example.com',
      senderName: 'ShareTable',
      appAddress: 'https://tables.example.com',
      allowText: false,
    });
    expect(formOf({ ...SERVER, user: null, appAddress: null }).signIn).toBe(false);
    expect(formOf({ ...SERVER, user: null, appAddress: null }).appAddress).toBe('');
  });

  it('proposes a port for each encryption, but keeps one the person typed', () => {
    expect(portFor('tls')).toBe('465');
    expect(portFor('startTls')).toBe('587');
    expect(portFor('none')).toBe('25');
    expect(portAfterEncryption('tls', 'startTls', '465')).toBe('587');
    expect(portAfterEncryption('startTls', 'tls', '587')).toBe('465');
    expect(portAfterEncryption('tls', 'none', '')).toBe('25');
    expect(portAfterEncryption('tls', 'startTls', '2525')).toBe('2525');
  });

  it('sends the password only when one was typed', () => {
    const form = { ...formOf(SERVER), password: '' };
    const without = mailInput(form);
    expect('password' in without).toBe(false);
    expect(without).toEqual({
      host: 'smtp.example.com',
      port: 587,
      encryption: 'startTls',
      user: 'mailer',
      sender: { address: 'news@example.com', name: 'ShareTable' },
      allowText: false,
      appAddress: 'https://tables.example.com',
    });
    expect(mailInput({ ...form, password: 'secret' }).password).toBe('secret');
  });

  it('trims what is sent and turns off sign-in and an empty app address', () => {
    const form = {
      ...formOf(null), host: ' SMTP.Example.COM ', port: '465', encryption: 'tls' as const,
      signIn: false, user: 'ignored', password: 'ignored', senderAddress: ' a@b.c ',
      senderName: ' News ', appAddress: '  ', allowText: true,
    };
    const input = mailInput(form);
    expect(input.host).toBe('smtp.example.com');
    expect(input.user).toBeNull();
    expect('password' in input).toBe(false);
    expect(input.sender).toEqual({ address: 'a@b.c', name: 'News' });
    expect(input.appAddress).toBeNull();
    expect(input.allowText).toBe(true);
  });

  it('needs the password again when the server or its sign-in changes', () => {
    const form = formOf(SERVER);
    expect(passwordNeeded(form, SERVER)).toBe(false);
    expect(passwordNeeded({ ...form, password: 'typed' }, SERVER)).toBe(false);
    expect(passwordNeeded({ ...form, signIn: false }, SERVER)).toBe(false);
    expect(passwordNeeded({ ...form, host: 'other.example.com' }, SERVER)).toBe(true);
    expect(passwordNeeded({ ...form, port: '25' }, SERVER)).toBe(true);
    expect(passwordNeeded({ ...form, encryption: 'tls' }, SERVER)).toBe(true);
    expect(passwordNeeded({ ...form, user: 'other' }, SERVER)).toBe(true);
    expect(passwordNeeded({ ...form, host: ' SMTP.EXAMPLE.COM ', port: '587' }, SERVER)).toBe(false);
    expect(passwordNeeded(form, { ...SERVER, hasPassword: false })).toBe(true);
    expect(passwordNeeded({ ...formOf(null), signIn: true, user: 'mailer' }, null)).toBe(true);
  });

  it('knows when the form differs from the stored server', () => {
    expect(hasChanges(formOf(SERVER), SERVER)).toBe(false);
    expect(hasChanges(EMPTY_FORM, null)).toBe(false);
    expect(hasChanges({ ...formOf(SERVER), password: 'new' }, SERVER)).toBe(true);
    expect(hasChanges({ ...formOf(SERVER), host: 'other.example.com' }, SERVER)).toBe(true);
    expect(hasChanges({ ...formOf(SERVER), allowText: true }, SERVER)).toBe(true);
    expect(hasChanges({ ...formOf(SERVER), appAddress: '' }, SERVER)).toBe(true);
    expect(hasChanges({ ...EMPTY_FORM, senderAddress: 'a@b.c' }, null)).toBe(true);
    expect(hasChanges({ ...formOf(SERVER), host: ' SMTP.EXAMPLE.COM ', port: '587' }, SERVER)).toBe(false);
  });
});
