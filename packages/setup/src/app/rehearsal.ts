import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Setting } from '../guide/context.ts';
import { Place } from '../place.ts';
import { startAlone } from '../systems/system.ts';
import type { System } from '../systems/system.ts';
import type { Autostart } from '../systems/autostart.ts';
import type { Computer } from '../systems/computer.ts';
import { Known } from './known.ts';

/** In place of the computer: writes down what it was asked for, and says yes. */
function writtenDown(folder: string, kind: Pick<Computer, 'desktop' | 'firewall' | 'firewallByHand' | 'distrustByHand'>): Computer {
  const note = (...words: (string | number)[]): void => { appendFileSync(join(folder, 'asked.txt'), `${words.join(' ')}\n`); };
  let hasIcon = false;
  return {
    firewall: kind.firewall, firewallByHand: (port) => kind.firewallByHand(port),
    hasOpened: () => Promise.resolve(null),
    openFirewall: (port) => { note('openFirewall', port); return Promise.resolve('done'); },
    closeFirewall: (port) => { note('closeFirewall', port); return Promise.resolve('done'); },
    trust: (pem) => { note('trust', pem.length); return Promise.resolve('done'); },
    distrustByHand: (pem) => kind.distrustByHand(pem),
    distrust: (pem) => { note('distrust', pem.length); return Promise.resolve('done'); },
    addToMenu: ({ folder: program }) => { note('addToMenu', program); return Promise.resolve(); },
    removeFromMenu: () => { note('removeFromMenu'); return Promise.resolve(); },
    desktop: kind.desktop, hasDesktopIcon: () => Promise.resolve(hasIcon),
    addToDesktop: () => { note('addToDesktop'); hasIcon = true; return Promise.resolve(); },
    removeFromDesktop: () => { note('removeFromDesktop'); hasIcon = false; return Promise.resolve(); },
    // Whole or not at all, because somebody waits for it.
    showWindow: (url) => { note('showWindow'); writeFileSync(join(folder, 'address.txt'), `${url}\n`); },
    browsers: () => ['chrome', 'edge', 'firefox'], usualBrowser: () => Promise.resolve('chrome'),
    openTab: (url, browser) => { note('openTab', browser ?? 'usual'); writeFileSync(join(folder, 'tab.txt'), `${url}\n`); return Promise.resolve(true); },
    showFolder: (path) => { note('showFolder', path); },
  };
}

/**
 * The setup as it is, with everything in one folder: nothing starts with the computer, and the computer itself is asked for nothing. For trying out a file that
 * was built, and for whoever wants to see the pages first. The address of the window stands in `address.txt`, and in `tab.txt` the one that a browser would be
 * started with. The browsers are made up, too.
 */
export function rehearsal(folder: string, { release, port, system, computer }: Pick<Setting, 'release' | 'system' | 'computer'> & { port: number }): Setting {
  mkdirSync(folder, { recursive: true });
  let starts: Autostart = 'missing';
  return {
    mode: 'setup', release, place: new Place(join(folder, 'program')), known: new Known(join(folder, 'app')), computer: writtenDown(folder, computer),
    // Nothing of a rehearsal gets on the internet.
    cloudflare: { find: () => null, run: () => Promise.resolve({ code: -1, said: '' }), certificate: '' },
    system: {
      ...system, register: () => { starts = 'on'; }, switchOff: () => { starts = 'off'; }, unregister: () => { starts = 'missing'; }, registeredAt: () => null, startsItself: () => starts,
      removeLater: () => Promise.resolve(), start: (_, command, direct) => { startAlone(direct, dirname(command)); },
    },
    wanted: { data: join(folder, 'ShareTable data'), downloads: join(folder, 'downloads'), port, name: 'ShareTableRehearsal', autostart: true },
  };
}
