import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { root } from '../files.ts';

interface Listed { name: string; versions: string[]; paths: string[]; license: string }

/** The licence texts of everything that is shipped, because those licences ask for it. */
export function licenceTexts(): string {
  const out = execFileSync('pnpm licenses list --json --prod', { cwd: root, encoding: 'utf8', shell: true, maxBuffer: 50_000_000 });
  const all = Object.values(JSON.parse(out) as Record<string, Listed[]>).flat().sort((a, b) => (a.name < b.name ? -1 : 1));
  const parts = all.map(({ name, versions, paths, license }) => {
    const texts = paths.flatMap((path) => readdirSync(path).filter((file) => /^(licen[sc]e|copying|notice)/i.test(file)).map((file) => readFileSync(join(path, file), 'utf8').trim()));
    return `${name} ${versions.join(', ')} (${license})\n\n${[...new Set(texts)].join('\n\n') || 'The package names this licence and brings no text of its own.'}`;
  });
  return `ShareTable contains the following packages.\n\n${parts.join(`\n\n${'-'.repeat(80)}\n\n`)}\n`;
}
