import { spawnSync } from 'node:child_process';
import { report, root } from './files.ts';

/** Known security holes in packages. Needs the internet; without it the result is "not checked", not "found something". */
const run = spawnSync('pnpm audit --json', { cwd: root, encoding: 'utf8', shell: true });
let answer: { metadata?: { vulnerabilities?: Record<string, number> }; advisories?: Record<string, { module_name: string; severity: string; title: string }> } | null = null;
try { answer = JSON.parse(run.stdout); } catch { /* no usable answer, handled below */ }

if (!answer?.metadata?.vulnerabilities) {
  console.log('holes: NOT CHECKED, the list of known holes could not be loaded. Run again with internet before a merge.');
  // On a build server there is internet, so it is a mistake there.
  if (process.env['CI']) process.exitCode = 1;
} else {
  const serious = Object.values(answer.advisories ?? {}).filter((hole) => hole.severity !== 'low' && hole.severity !== 'info');
  const total = Object.entries(answer.metadata.vulnerabilities).filter(([level]) => level !== 'low' && level !== 'info').reduce((sum, [, count]) => sum + count, 0);
  const problems = serious.map((hole) => `${hole.module_name} (${hole.severity}): ${hole.title}`);
  report('holes', problems.length > 0 || total === 0 ? problems : [`${total} hole(s), see "pnpm audit"`], 'no known holes');
}
