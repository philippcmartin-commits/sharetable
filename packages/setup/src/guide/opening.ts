import type { Place } from '../place.ts';
import type { Known } from '../app/known.ts';
import type { Computer } from '../systems/computer.ts';
import type { BrowserName } from '../window/installed.ts';
import type { News, PageServer } from '../window/server.ts';

/** `waiting`: a browser was started. `arrived`: ShareTable is there. `late`: it should have been there by now. */
type Stage = 'waiting' | 'arrived' | 'late';
/** Each time this long: until the browser comes, and from then until ShareTable runs in it. */
const PATIENCE_MS = 20_000;

/** What is opened. `address` is asked for anew each time, because the code of the first admin is gone once there is one. */
interface Target { /** The ShareTable on this computer, or that of somebody else. */ isHere: boolean; address: () => string | Promise<string> }
interface Tab {
  target: Target; address: string; browser: BrowserName | null; name: BrowserName | null; isStarted: boolean; openedAt: number; /** Since when it is waited for. */ since: number;
  hasCome: boolean; stage: Stage; copy: string | null;
}
/** As a page shows it. `hasCome`: the browser asked for the page. `copy`: for another browser. Works only once if a secret stands behind it. */
export interface Shown { stage: Stage; isHere: boolean; hasCome: boolean; browser: BrowserName | null; /** null: nobody can tell which one it is. */ name: BrowserName | null; origin: string; copy: { address: string; isOnce: boolean } }

/** ShareTable itself, in the browser of the person. It never opens in the window of these pages, whose browser may be another one and block what ShareTable needs. */
export class Opening {
  readonly #setting: { place: Place; known: Known; computer: Computer };
  readonly #server: () => Pick<PageServer, 'wayTo' | 'tell'>;
  #tab: Tab | null = null;
  constructor(setting: { place: Place; known: Known; computer: Computer }, server: () => Pick<PageServer, 'wayTo' | 'tell'>) { this.#setting = setting; this.#server = server; }

  /** The browser that ShareTable opens with. null: the usual one of this computer, also if the chosen one is gone. */
  get chosen(): BrowserName | null { const { known: { browser }, computer } = this.#setting; return browser !== null && computer.browsers().includes(browser) ? browser : null; }

  /** Resolves with the page that says how it goes on. */
  async open(target: Target, browser = this.chosen): Promise<News> {
    const { computer } = this.#setting;
    const address = await target.address();
    const tab: Tab = { target, address, browser, name: browser ?? await computer.usualBrowser(), isStarted: true, openedAt: Date.now(), since: Date.now(), hasCome: false, stage: 'waiting', copy: null };
    this.#tab = tab;
    tab.isStarted = await computer.openTab(this.#server().wayTo(address, () => { come(tab); }), browser);
    this.look();
    return { to: '/opened' };
  }
  /** The same once more, or in another browser. null: nothing was opened so far. */
  again(browser: BrowserName | null | undefined): Promise<News> | null { return this.#tab && this.open(this.#tab.target, browser === undefined ? this.#tab.browser : browser); }

  get shown(): Shown | null {
    if (!this.#tab) return null;
    const { target: { isHere }, address, browser, name, hasCome, stage } = this.#tab;
    return { stage, isHere, hasCome, browser, name, origin: new URL(address).origin, copy: this.#copy(this.#tab) };
  }
  #copy(tab: Tab): Shown['copy'] {
    if (!tab.address.includes('#')) return { address: tab.address, isOnce: false };
    return { address: tab.copy ??= this.#server().wayTo(tab.address, () => { tab.copy = null; come(tab); }, false), isOnce: true };
  }

  /** Called every now and then. Pages that show something else by now are told. */
  look(): void {
    const tab = this.#tab;
    if (!tab || tab.stage === 'arrived') return;
    const before = tab.stage;
    const isLate = Date.now() - tab.since >= PATIENCE_MS || !(tab.isStarted || tab.hasCome);
    tab.stage = this.#hasArrived(tab) ? 'arrived' : isLate ? 'late' : 'waiting';
    if (tab.stage !== before) this.#server().tell({ to: '/opened' }, pageName(before));
  }
  /** Only the ShareTable on this computer says that it runs in a browser, and older versions don't. Of others it is only known that the browser went there. */
  #hasArrived({ target, openedAt, hasCome }: Tab): boolean {
    const at = target.isHere ? this.#setting.place.state?.arrivedAt : undefined;
    return at === undefined ? hasCome : at !== null && Date.parse(at) >= openedAt;
  }
  /** What a page has missed while it was loading. */
  newsFor(page: string): News | null { return this.#tab && page.startsWith(PAGE) && page !== pageName(this.#tab.stage) ? { to: '/opened' } : null; }
}
/** The first start of a browser can be slow. From here on ShareTable has as much time again. */
function come(tab: Tab): void { if (!tab.hasCome) [tab.hasCome, tab.since] = [true, Date.now()]; }
const PAGE = 'opened-';
export const pageName = (stage: Stage): string => `${PAGE}${stage}`;
