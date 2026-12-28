import type { Job } from '../install.ts';
import type { Place } from '../place.ts';
import type { Trouble } from '../refusal.ts';
import type { Repaired } from '../repair.ts';
import type { Known, Use } from '../app/known.ts';
import type { Found, Options } from '../join/find.ts';
import type { Computer } from '../systems/computer.ts';
import type { System } from '../systems/system.ts';
import type { Html } from '../window/html.ts';
import type { Asked } from '../window/server.ts';
import type { Cloudflare, WhyNoTunnel } from '../tunnel/cloudflare.ts';
import type { Opening } from './opening.ts';
import type { Work } from './work.ts';

/** `setup`: out of the file that somebody downloaded. `app`: "ShareTable" in the menu, on a computer where it is installed. */
export interface Setting {
  mode: 'setup' | 'app'; place: Place; system: System; computer: Computer; known: Known;
  /** The folder of the program that is running this. */ release: string;
  /** What is suggested, and what isn't asked. */ wanted: { data: string; downloads: string; port: number; name: string; autostart: boolean };
  /** How a server is looked for. */ find?: Options;
  /** For an address on the internet. */ cloudflare: Cloudflare;
  /** What the page "Network" of ShareTable suggests for other devices. */ doorPort?: number;
}
export interface Context extends Setting {
  work: Work;
  /** ShareTable in the browser of the person. */ opening: Opening;
  /** The link that somebody pasted, or that a website handed over. */ link: string;
  use: Use | null;
  /** What somebody has chosen before installing. */ wishes: { autostart: boolean; desktop: boolean };
  /** What didn't work while installing, though the rest did. */ troubles: Set<Trouble>;
  /** What a repair in this window has done. */ repaired: Repaired | null;
  /** The person has said yes to removing ShareTable: it is done once this window is closed. */ leaving: Leaving | null;
  /** Why there is no address on the internet, right after somebody tried. */ notPublic: NotPublic | null;
  /** What stands behind the link, and the secret of the invite in it. It is only sent by the browser of the person, and only after everything was checked. */ found: { server: Found; invite: string | null } | null;
}

/** `secondFactor`: somebody who manages this ShareTable has none. `notOpened`: all was well at Cloudflare, but not here. `said`: what the program of Cloudflare said, or what went wrong. */
export interface NotPublic { why: WhyNoTunnel | 'secondFactor' | 'notOpened'; host: string; said: string; /** At Cloudflare the name still leads to a tunnel that is gone. */ isLeft: boolean }
/** `commands`: what couldn't be taken back, for somebody to type. `isInBrowsers`: certificates that were installed there by hand. */
interface Leaving { data: string | null; commands: readonly string[]; isInBrowsers: boolean; /** What is left at Cloudflare. */ tunnel: { name: string; host: string } | null }

/** A page: its name for screen readers and the window, and what is on it. */
export interface Page { title: string; body: Html | readonly Html[]; /** What it hears of: `waiting` of the end of the work, one of `opened-…` of ShareTable in a browser. */ hears?: string;
  /** Nothing answers any more after it. */ isLast?: boolean; /** Nobody needs this window any more. */ isClosed?: boolean }
export type Answer = Page | { to: string } | null;
type Handler = (context: Context, asked: Asked) => Answer | Promise<Answer>;
/** Each address with what it shows, and what a form on it does. */
export type Routes = Readonly<Record<`/${string}`, { get?: Handler; post?: Handler }>>;

/** The page itself says what is being done. */
export const jobOf = ({ place, system, release, troubles }: Context): Job => ({ place, system, release, say: () => {}, warn: (trouble) => { troubles.add(trouble); } });
