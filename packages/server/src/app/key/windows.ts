import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { KeyProblem } from './protection.ts';
import type { KeyProtection } from './protection.ts';

/** A cold start of PowerShell on a slow disk takes some seconds. */
const LONGEST_MS = 60_000;
/** Says what the bytes are for. It is not secret; Windows only gives them back to someone who says the same. */
/** The name of the program before 0.6.0. With another one, Windows wouldn't give back any older key. */
const PURPOSE = 'ShareTable encryption key';
/** The exit code for "Windows refuses", so that everything else is told apart from it. */
const REFUSED = 3;
const NOT_WORKING = 'Windows protects it with PowerShell, and that did not work or took too long. Try again. Where PowerShell is not allowed, the key can be in a file of your own that TOASTABLE_KEY_FILE names.';
const OTHER_ACCOUNT = 'Windows opens it only for the account and on the computer it was made with. Start Toastable with that account. '
  + 'On another computer, or if an admin has reset the password of the Windows account, the key has to come from a backup.';

/* `Add-Type` would be shorter, but to find that command PowerShell looks through all modules of the computer: 20 seconds at each call where there are many. With 'None' it never looks. */
/* The key comes and goes as Base64 through pipes. Nothing of it is on the command line, where every program of the account could read it. */
const script = (work: string): string => `
$ErrorActionPreference = 'Stop'
$PSModuleAutoLoadingPreference = 'None'
try {
  [void][Reflection.Assembly]::Load('System.Security, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b03f5f7f11d50a3a')
  $purpose = [Text.Encoding]::UTF8.GetBytes('${PURPOSE}')
  $user = [Security.Cryptography.DataProtectionScope]::CurrentUser
  $given = [Convert]::FromBase64String([Console]::In.ReadToEnd().Trim())
  ${work}
  [Console]::Out.Write([Convert]::ToBase64String($result))
  exit 0
} catch [Security.Cryptography.CryptographicException] { exit ${REFUSED} } catch { exit 1 }`;
/** Opens at once what it has closed, so that no key is replaced by something that can't be read. */
const PROTECT = script(`$result = [Security.Cryptography.ProtectedData]::Protect($given, $purpose, $user)
  $again = [Security.Cryptography.ProtectedData]::Unprotect($result, $purpose, $user)
  if ([Convert]::ToBase64String($again) -ne [Convert]::ToBase64String($given)) { exit 1 }`);
const OPEN = script('$result = [Security.Cryptography.ProtectedData]::Unprotect($given, $purpose, $user)');

/** Windows' own PowerShell by its full path, without a profile and without anything of our environment: no program or module that somebody put into a path is loaded. */
function ask(work: string, given: Buffer): { status: number | null; answer: Buffer } {
  const root = process.env['SystemRoot'] ?? 'C:\\Windows';
  const { status, stdout } = spawnSync(join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', work], {
    input: given.toString('base64'), encoding: 'utf8', timeout: LONGEST_MS, windowsHide: true, cwd: join(root, 'System32'), env: { SystemRoot: root }, stdio: ['pipe', 'pipe', 'ignore'],
  });
  return { status, answer: Buffer.from(stdout ?? '', 'base64') };
}

/** DPAPI: Windows gives the key back only to the same account on the same computer. */
export const windowsProtection: KeyProtection = {
  mark: 'dpapi',
  protect(key) {
    const { status, answer } = ask(PROTECT, key);
    if (status !== 0 || answer.length === 0) throw new KeyProblem(NOT_WORKING);
    return answer;
  },
  open(stored) {
    const { status, answer } = ask(OPEN, stored);
    if (status === REFUSED) throw new KeyProblem(OTHER_ACCOUNT);
    if (status !== 0) throw new KeyProblem(NOT_WORKING);
    return answer;
  },
};
