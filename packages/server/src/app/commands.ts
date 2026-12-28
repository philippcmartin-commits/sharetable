import { setNetworkSchema } from '@sharetable/shared';
import { createResetCodeOnServer, removeSecondFactorOnServer, restoreOnServer, withoutSecondFactor } from '../accounts/index.ts';
import { doorBeforeInternet, setNetworkOnServer } from '../network/settings.ts';
import type { NetworkContext } from '../network/settings.ts';

export interface CommandWords { /** What stands behind the name of the command. */ what: string | undefined; doorPort: string | undefined; from: string | undefined; before?: string | undefined }

const forPerson = (run: (parts: NetworkContext, email: string) => string | null) => (parts: NetworkContext, { what }: CommandWords): string => {
  if (!what) throw new Error('Say for whom: the email address of the account');
  const said = run(parts, what);
  if (said === null) throw new Error('No account with this address needs that.');
  return said;
};

/** From the internet anybody can try passwords, so for whoever manages this ShareTable a password alone isn't enough. */
function needSecondFactors({ accounts }: NetworkContext): void {
  const missing = withoutSecondFactor(accounts);
  if (missing.length > 0 || !accounts.data.users.exist()) throw new Error(`No second factor: ${missing.join(', ') || 'nobody has an account yet'}`);
}
function openForProxy(parts: NetworkContext, { what, doorPort = '4343', from, before }: CommandWords, isForInternet = false): string {
  const wanted = setNetworkSchema.safeParse({ kind: 'proxy', address: what ?? '', port: Number(doorPort), from: from ?? null, before: before ?? null });
  if (!wanted.success) throw new Error(wanted.error.issues[0]?.message ?? 'This is not an address');
  if (wanted.data.kind !== 'proxy') throw new Error('This is not an address');
  setNetworkOnServer(parts, wanted.data, isForInternet);
  return `${what} is let in on port ${doorPort}, ${from ? `only through ${from}` : 'only through a program on this computer'}. It counts from the next start.`;
}
const ONLY_HERE = 'Only this computer reaches ShareTable from the next start.'; // no text
/** For someone who sits at the server. Whoever can use this can read the data folder anyway. */
export const COMMANDS: Record<string, (parts: NetworkContext, words: CommandWords) => string> = {
  'reset-password': forPerson(({ accounts }, email) => { const made = createResetCodeOnServer(accounts, email); return made && `Code for a new password, valid for one hour:\n${made.secret}`; }),
  'remove-second-factor': forPerson(({ accounts }, email) => (removeSecondFactorOnServer(accounts, email) ? 'The authenticator app is turned off.' : null)),
  'restore-account': forPerson(({ accounts }, email) => (restoreOnServer(accounts, email) ? 'This person can sign in again.' : null)),
  // On a rented server nobody can open the settings before the door is open.
  'open-for-proxy': (parts, words) => openForProxy(parts, words),
  // For a tunnel, which the program that keeps the server running looks after (`packages/setup/src/tunnel`).
  'ready-for-internet': (parts) => { needSecondFactors(parts); return 'Everybody who manages this ShareTable has a second factor.'; },
  'open-to-internet': (parts, words) => { needSecondFactors(parts); return openForProxy(parts, { ...words, from: undefined, before: undefined }, true); },
  'leave-internet': (parts) => {
    const port = doorBeforeInternet(parts);
    setNetworkOnServer(parts, port === null ? { kind: 'off' } : { kind: 'certificate', port, newAuthority: false });
    return port === null ? ONLY_HERE : 'The way in for devices in the own network is back.';
  },
  'close-door': (parts) => {
    setNetworkOnServer(parts, { kind: 'off' });
    return ONLY_HERE;
  },
};
