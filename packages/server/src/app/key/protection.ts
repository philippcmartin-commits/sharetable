/** How the key is kept in its file. Given in when a data folder is opened, so that tests need no PowerShell. */
export interface KeyProtection {
  /** In front of what is stored, so that a file says by itself how it is closed. */ readonly mark: string;
  /** Both throw a `KeyProblem`. */ protect(key: Buffer): Buffer; open(stored: Buffer): Buffer;
}
/** The message says in whole sentences why a key can't be used and what to do. It never has anything of the key in it. */
export class KeyProblem extends Error {}
