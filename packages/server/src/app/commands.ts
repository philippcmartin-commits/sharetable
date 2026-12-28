import { setNetworkSchema } from '@sharetable/shared';
import { createResetCodeOnServer, removeSecondFactorOnServer, restoreOnServer } from '../accounts/index.ts';
import { setNetworkOnServer } from '../network/settings.ts';
import type { NetworkContext } from '../network/settings.ts';

export interface CommandWords { /** What stands behind the name of the command. */ what: string | undefined; doorPort: string | undefined; from: string | undefined; before?: string | undefined }

const forPerson = (run: (parts: NetworkContext, email: string) => string | null) => (parts: NetworkContext, { what }: CommandWords): string => {
  if (!what) throw new Error('Say for whom: the email address of the account');
  const said = run(parts, what);
  if (said === null) throw new Error('No account with this address needs that.');
  return said;
};

/** For someone who sits at the server. Whoever can use this can read the data folder anyway. */
export const COMMANDS: Record<string, (parts: NetworkContext, words: CommandWords) => string> = {
  'reset-password': forPerson(({ accounts }, email) => { const made = createResetCodeOnServer(accounts, email); return made && `Code for a new password, valid for one hour:\n${made.secret}`; }),
  'remove-second-factor': forPerson(({ accounts }, email) => (removeSecondFactorOnServer(accounts, email) ? 'The authenticator app is turned off.' : null)),
  'restore-account': forPerson(({ accounts }, email) => (restoreOnServer(accounts, email) ? 'This person can sign in again.' : null)),
  // On a rented server nobody can open the settings before the door is open.
  'open-for-proxy': (parts, { what, doorPort = '4343', from, before }) => {
    const wanted = setNetworkSchema.safeParse({ kind: 'proxy', address: what ?? '', port: Number(doorPort), from: from ?? null, before: before ?? null });
    if (!wanted.success) throw new Error(wanted.error.issues[0]?.message ?? 'This is not an address');
    if (wanted.data.kind !== 'proxy') throw new Error('This is not an address');
    setNetworkOnServer(parts, wanted.data);
    return `${what} is let in on port ${doorPort}, ${from ? `only through ${from}` : 'only through a program on this computer'}. It counts from the next start.`;
  },
  'close-door': (parts) => {
    setNetworkOnServer(parts, { kind: 'off' });
    return 'Only this computer reaches ShareTable from the next start.';
  },
};
