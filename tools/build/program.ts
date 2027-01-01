import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { rolldown } from 'rolldown';
import { readProject, root } from '../files.ts';
import { frameScript } from './frame.ts';
import { licenceTexts } from './licences.ts';

/** For which systems `isolated-vm` comes ready made. */
const SYSTEMS = ['win32-x64', 'linux-x64', 'linux-arm64', 'darwin-arm64'] as const;
type System = (typeof SYSTEMS)[number];

function systemNamed(name: string): System {
  const known = SYSTEMS.find((system) => system === name);
  if (!known) throw new Error(`Scripts can't run on ${name}. Known: ${SYSTEMS.join(', ')}`);
  return known;
}
export const thisSystem = (): System => systemNamed(`${process.platform}-${process.arch}`);

/**
 * The whole program in one folder, for Node and nothing else: `server.js`, `backup.js`, `log.js` and `translate.js` that it runs in threads of their own, `frame.js` and `tailwind.css` for extensions, `manage.js` that installs it and keeps it running, the app in the browser, the runner of scripts, the one package with
 * native code, the log of changes, and the licences. What is built is what the tests ran, only put together. `builtApp`: where the app in the browser lies, if it was built already.
 */
export async function buildProgram(folder: string, systems: readonly System[], version = (JSON.parse(readProject('package.json')) as { version: string }).version, builtApp?: string): Promise<void> {
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  for (const [file, input] of [['server.js', 'packages/server/src/app/main.ts'], ['backup.js', 'packages/server/src/backup/thread.ts'], ['log.js', 'packages/server/src/db/logThread.ts'], ['translate.js', 'packages/extension-kit/src/translate/thread.ts'], ['manage.js', 'packages/setup/src/main.ts']] as const) {
    const bundle = await rolldown({
      input: join(root, input), platform: 'node', external: ['isolated-vm'], transform: { define: { BUILT_VERSION: JSON.stringify(version) } },
      onLog: (level, log) => { if (level === 'warn') throw new Error(log.message); },
    });
    // With names and lines as they are, so an error in the log says where it was.
    await bundle.write({ file: join(folder, file), format: 'esm', codeSplitting: false });
    await bundle.close();
  }

  if (builtApp === undefined) execFileSync(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'build', join(root, 'packages/web')], { stdio: ['ignore', 'ignore', 'inherit'] });
  cpSync(builtApp ?? join(root, 'packages/web/dist'), join(folder, 'app'), { recursive: true, filter: (path) => !path.endsWith('.vite') });
  cpSync(join(root, 'packages/script-runner/src'), join(folder, 'runner'), { recursive: true, filter: (path) => !path.endsWith('.md') });

  writeFileSync(join(folder, 'frame.js'), await frameScript());
  cpSync(join(root, 'packages/extension-kit/node_modules/tailwindcss/index.css'), join(folder, 'tailwind.css'));

  const isolatedVm = realpathSync(join(root, 'packages/script-runner/node_modules/isolated-vm'));
  const modules = join(folder, 'node_modules');
  for (const file of ['package.json', 'isolated-vm.js', 'LICENSE', ...systems.map((system) => `prebuilds/${system}`)]) cpSync(join(isolatedVm, file), join(modules, 'isolated-vm', file), { recursive: true });
  const loader = realpathSync(join(isolatedVm, '../node-gyp-build'));
  for (const file of ['package.json', 'index.js', 'node-gyp-build.js', 'LICENSE']) cpSync(join(loader, file), join(modules, 'node-gyp-build', file));

  // The program looks for newer versions there, once the project has a place and somebody has switched that on.
  // Only what is signed with one of `updateKeys` can be installed by a click (decision 040).
  // Error reports go to the address in `bugs`. Without it nobody is offered to send one.
  const { repository, bugs, updateKeys } = JSON.parse(readProject('package.json')) as { repository?: unknown; bugs?: unknown; updateKeys?: unknown };
  const more = { repository, bugs, updateKeys };
  writeFileSync(join(folder, 'package.json'), `${JSON.stringify({ name: 'toastable', version, private: true, type: 'module', engines: { node: '>=26' }, ...more }, null, 2)}\n`);
  for (const file of ['CHANGELOG.md', 'LICENSE']) cpSync(join(root, file), join(folder, file));
  cpSync(join(root, 'docs/changes'), join(folder, 'changes'), { recursive: true });
  writeFileSync(join(folder, 'LICENCES.txt'), licenceTexts());
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { out: { type: 'string', default: join(root, 'dist/program') }, system: { type: 'string', multiple: true } } });
  await buildProgram(values.out, values.system?.map(systemNamed) ?? [thisSystem()]);
  console.log(`Built in ${values.out}`);
}
