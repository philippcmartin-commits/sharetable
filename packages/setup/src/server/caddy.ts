import { chmodSync, copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Run } from '../systems/run.ts';
import { must } from '../systems/run.ts';

const LINES = 'toastable.caddy';
interface Site { host: string; /** Where Toastable hears it. */ port: number; /** Caddy signs the certificate itself, so browsers warn. To try it without an address that everybody can reach. */ isOwnCertificate: boolean }

export const hasCaddy = async (run: Run): Promise<boolean> => (await run('caddy', ['version'])).code === 0;

/** From the packages of the system itself. false: it has none, or this system installs programs in another way. */
export async function installCaddy(run: Run): Promise<boolean> {
  if ((await run('apt-get', ['--version'])).code === 0) {
    await must(run, 'apt-get', 'update');
    return (await run('env', ['DEBIAN_FRONTEND=noninteractive', 'apt-get', 'install', '--yes', 'caddy'])).code === 0;
  }
  return (await run('dnf', ['--version'])).code === 0 && (await run('dnf', ['install', '--assumeyes', 'caddy'])).code === 0;
}

const siteLines = ({ host, port, isOwnCertificate }: Site): string => `# Written by "server" of the setup of Toastable, which writes it anew each time.
${host} {
${isOwnCertificate ? '\ttls internal\n' : ''}\treverse_proxy 127.0.0.1:${port}
}
`;

/** Adds our lines beside everything that Caddy serves already. If it doesn't accept them, all of it is as before. */
export async function serve(run: Run, folder: string, site: Site): Promise<void> {
  const [main, ours] = [join(folder, 'Caddyfile'), join(folder, LINES)];
  const before = [main, ours].map((file) => [file, existsSync(file) ? readFileSync(file, 'utf8') : null] as const);
  const text = before[0]?.[1] ?? '';
  const isKnown = text.split('\n').some((line) => line.trim() === `import ${LINES}`);
  writeFileSync(ours, siteLines(site));
  // Caddy runs with an account of its own.
  chmodSync(ours, 0o644);
  if (!isKnown) {
    if (existsSync(main)) copyFileSync(main, `${main}.before-toastable`);
    writeFileSync(main, `${text}${text === '' || text.endsWith('\n') ? '' : '\n'}\nimport ${LINES}\n`);
  }
  const { code, said } = await run('caddy', ['validate', '--config', main, '--adapter', 'caddyfile']);
  if (code !== 0) {
    // An empty file is a valid one, so nothing has to be deleted here.
    for (const [file, was] of before) writeFileSync(file, was ?? '');
    throw new Error(`Caddy doesn't accept the lines for ${site.host}, so its settings are as before. It said:\n${said.slice(-1500)}`);
  }
  await must(run, 'systemctl', 'enable', 'caddy');
  await must(run, 'systemctl', 'reload-or-restart', 'caddy');
}
