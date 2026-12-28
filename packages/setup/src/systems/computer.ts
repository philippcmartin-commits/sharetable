import type { Place } from '../place.ts';
import type { BrowserName } from '../window/installed.ts';

/** `refused`: the person, or somebody who may decide about this computer, said no. `byHand`: this can't be done from here, the person is told how. */
export type Done = 'done' | 'refused' | 'byHand';

/**
 * Everything that changes the computer outside of our own folders, or that shows something on its screen. Tests and rehearsals have one that only writes down
 * what it was asked for, so no test ever changes a computer.
 */
export interface Computer {
  /** Others may reach this one port, in private networks only. Asks for an administrator, for this step alone. */ openFirewall(port: number, place: Place): Promise<Done>;
  closeFirewall(port: number, place: Place): Promise<Done>;
  /** Whether our rule for this port is there. Only looks, without an administrator. null: that can't be seen here. */ hasOpened(port: number): Promise<boolean | null>;
  /** `asks`: for an administrator. `byHand`: somebody has to type a command. `none`: nothing to do, this system asks by itself when it is time. */ readonly firewall: 'asks' | 'byHand' | 'none';
  /**
   * What an administrator has to type. `name`: of the firewall. null: none was found that is switched on, so nothing has to be typed; there may be one that
   * ShareTable doesn't know.
   */
  firewallByHand(port: number): Promise<{ name: string | null; open: string; close: string }>;
  /** Browsers of this account believe this authority from now on. The system asks the person itself. */ trust(pem: string): Promise<Done>;
  distrust(pem: string): Promise<Done>;
  /** The same as a line to type. Empty where it was never done from here. */ distrustByHand(pem: string): string;
  /** "ShareTable" in the menu, links that begin with `sharetable:`, and on Windows a line in its list of programs. */ addToMenu(place: Place): Promise<void>;
  /** Only if it leads to this one: there may be a second ShareTable on the computer. */ removeFromMenu(place: Place): Promise<void>;
  /** `icon`: "ShareTable" on the desktop, the same as in the menu. `dock`: a Mac has the Dock in its place, and only the person can put something there. */ readonly desktop: 'icon' | 'dock';
  /** Whether an icon is there that leads to this one, however it came there. */ hasDesktopIcon(place: Place): Promise<boolean>;
  /** With `dock`: shows the app in its folder, from where the person pulls it over. */ addToDesktop(place: Place): Promise<void>;
  /** Only if it leads to this one. */ removeFromDesktop(place: Place): Promise<void>;
  /** The window of the setup and the app, for their own pages. ShareTable itself opens with `openTab`. */ showWindow(url: string): void;
  /** The browsers that are on this computer. */ browsers(): readonly BrowserName[];
  /** The one that this computer opens websites with. null: nobody can tell, or it is one we don't know. */ usualBrowser(): Promise<BrowserName | null>;
  /**
   * An ordinary tab. `browser` null: in the usual one. Other programs can read the address, so it has to be one that works once (`PageServer.wayTo`).
   * false: no browser could be started. true says only that, and not that a page came.
   */
  openTab(url: string, browser: BrowserName | null): Promise<boolean>;
  showFolder(path: string): void;
}

/** What goes into a command of an administrator is a number and nothing else. Below 1024 are the ports of the system. */
export function needPort(port: number): number {
  if (!Number.isInteger(port) || port < 1024 || port > 65_535) throw new Error(`${port} is not a port that others may reach`);
  return port;
}
