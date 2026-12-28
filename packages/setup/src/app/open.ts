import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { homedir } from 'node:os';
import { setTimeout as pause } from 'node:timers/promises';
import { Guide } from '../guide/guide.ts';
import type { Setting } from '../guide/context.ts';

const LOOK_MS = 400;
/** The last page still gets its style and its script. */
const LAST_PAGE_MS = 1500;
const LONGEST_LINK = 16_384;
/** What `ShareTable-Setup.exe` waits for before it takes its own small window away. */
const SHOWN = 'The window is open';

/** `wasSeen` false: no browser ever showed it. `leaves`: the person wants ShareTable to be removed, and everything they had to be asked is done. */
interface Ended { wasSeen: boolean; leaves: boolean }
/** Opens a window with the pages and waits until it is closed. */
export async function openWindow(setting: Setting, { link = '', say = () => {} }: { link?: string; say?: (line: string) => void } = {}): Promise<Ended> {
  const guide = new Guide(setting, link);
  const server = await guide.open();
  const { place, computer, mode } = setting;
  computer.showWindow(server.newWindow());
  let isOver = false;
  const ended = server.ended.then(() => { isOver = true; });
  // Files, as with the server: they work the same on every system.
  for (let isSaid = false; !isOver;) {
    if (!isSaid && server.wasSeen) { say(SHOWN); isSaid = true; }
    guide.context.opening.look();
    if (guide.isOver) { await Promise.race([ended, pause(LAST_PAGE_MS)]); server.close(); }
    if (mode === 'app' && !guide.isOver) {
      const asked = place.windowAsked('show');
      if (asked !== null) { guide.context.link = asked; computer.showWindow(server.newWindow()); }
      if (place.windowAsked('close') !== null && !guide.isBusy) server.close();
    }
    await Promise.race([ended, pause(LOOK_MS)]);
  }
  return { wasSeen: server.wasSeen, leaves: guide.context.leaving !== null };
}

/** "ShareTable" in the menu. There is one app at a time: a second start only brings the first one back. */
export async function openApp(setting: Setting, link: string, say: (line: string) => void): Promise<boolean> {
  const { place, system } = setting;
  let lock = place.lockWindow();
  while (!lock) {
    place.askWindow('show', link);
    // One that is just closing doesn't take it any more. Then this one is the app.
    while (place.isWindowAsked('show')) { if (!place.isWindowOpen) break; await pause(LOOK_MS); }
    if (!place.isWindowAsked('show')) return true;
    lock = place.lockWindow();
  }
  let end: Ended;
  try {
    for (const old of ['show', 'close'] as const) place.windowAsked(old);
    end = await openWindow({ ...setting, mode: 'app' }, { link, say });
  } finally { lock.release(); }
  if (end.leaves) await system.removeLater(place.command);
  return end.wasSeen;
}

/** What a website handed over may have an invite in it, and every program can read with which words another one was started. So it goes on through a channel that only the two have. */
export async function openElsewhere(link: string, manage: string): Promise<void> {
  const app = spawn(process.execPath, [manage, 'open', '--link'], { cwd: homedir(), detached: true, stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true });
  app.stdin.end(link);
  await once(app.stdin, 'close');
  app.unref();
}
export async function linkFrom(input: AsyncIterable<Buffer | string>): Promise<string> {
  let link = '';
  for await (const part of input) { link += String(part); if (link.length > LONGEST_LINK) return ''; }
  return link;
}
