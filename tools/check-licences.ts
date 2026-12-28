import { execSync } from 'node:child_process';
import { report, root } from './files.ts';
import { ALLOWED_LICENCES, DEV_LICENCE_EXCEPTIONS } from './limits.ts';

const list = (flags: string): Record<string, { name: string }[]> => {
  const out = execSync(`pnpm licenses list --json ${flags}`, { cwd: root, encoding: 'utf8' });
  return out.trim().startsWith('{') ? JSON.parse(out) : {};
};
/** "MIT OR GPL-3.0" is fine when one side is allowed. "AND" needs both. */
const allowed = (licence: string): boolean =>
  licence.replace(/[()]/g, '').split(' OR ').some((side) => side.split(' AND ').every((part) => ALLOWED_LICENCES.has(part.trim())));

const problems: string[] = [];
let count = 0;
for (const [licence, packages] of Object.entries(list(''))) {
  for (const { name } of packages) {
    count += 1;
    if (!allowed(licence) && !(name in DEV_LICENCE_EXCEPTIONS)) problems.push(`${name} has the licence "${licence}"`);
  }
}
if (Object.keys(DEV_LICENCE_EXCEPTIONS).length > 0) {
  for (const [licence, packages] of Object.entries(list('--prod'))) {
    for (const { name } of packages) if (!allowed(licence)) problems.push(`${name} ("${licence}") would be shipped with the app`);
  }
}
report('licences', problems, `${count} packages`);
