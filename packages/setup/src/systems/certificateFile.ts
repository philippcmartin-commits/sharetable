import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** For a program that wants a file. The folder is new and only for this account, and gone afterwards. */
export async function withCertificateFile<T>(pem: string, use: (file: string) => Promise<T>): Promise<T> {
  const folder = mkdtempSync(join(tmpdir(), 'sharetable-certificate-'));
  try {
    const file = join(folder, 'sharetable.crt');
    writeFileSync(file, pem, { mode: 0o600, flag: 'wx' });
    return await use(file);
  } finally { rmSync(folder, { recursive: true, force: true }); }
}
