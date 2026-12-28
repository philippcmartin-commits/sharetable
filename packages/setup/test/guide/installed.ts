import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CopiesMessage } from '../../../server/src/app/parent.ts';
import type { System } from '../../src/systems/system.ts';
import { madeUpSystem } from '../world.ts';
import { Visitor, freshSetting, madeUpComputer } from './world.ts';

/** A ShareTable with an admin, and the app on the same computer. `chosen`: the boxes of the setup. */
export async function withApp({ kind = 'windows', answers = {}, chosen = { autostart: 'yes', desktop: 'yes' } }: { kind?: System['kind']; answers?: Parameters<typeof madeUpComputer>[0]; chosen?: Record<string, string> } = {}) {
  const computer = madeUpComputer(answers);
  const world = freshSetting({ behaviour: 'quiet', computer });
  const system = madeUpSystem(world.place, { kind });
  const setting = { ...world.setting, system };
  const setup = await new Visitor(setting).send('/computer', { use: 'me' });
  await setup.send('/data', { folder: world.data, ...chosen });
  writeFileSync(join(world.data, 'admin'), '');
  const asked = [...computer.asked];
  computer.asked.length = 0;
  const app = await new Visitor({ ...setting, mode: 'app' }).go('/');
  return { ...world, setting, system, computer, setup, app, asked, url: `http://localhost:${world.place.settings.port}` };
}

export const COPIES: CopiesMessage['copies'] = {
  folders: [
    { path: 'E:\\Backups', good: { at: '2026-12-05T12:00:00.000Z', bytes: 48_200_000 }, copies: 6, damaged: 0, problem: null },
    { path: 'F:\\Old stick', good: null, copies: 0, damaged: 2, problem: 'folderMissing' },
  ],
  bases: [
    { id: 'appAAAAAAAAAAAAAA', name: 'Garden <plans>', snapshots: [{ at: '2026-12-02T10:00:00.000Z', isByHand: true }, { at: '2026-12-01T10:00:00.000Z', isByHand: false }] },
    { id: 'not-an-id/../admin', name: 'Odd', snapshots: [{ at: 'x', isByHand: true }] },
  ],
};
