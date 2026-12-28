import type { Said } from '../../../shared/src/language/speech.ts';
import { spoken } from '../../../shared/src/language/speech.ts';
import type { News } from '../window/server.ts';

/** What takes longer than a page may: the window shows it and goes on when it is done. One at a time. It goes to its end, with or without a window. */
export class Work {
  #title: Said = '';
  #line: Said = '';
  #end: News | null = null;
  #isBusy = false;
  #problem: unknown = null;
  readonly #tell: (news: News) => void;
  /** `tell`: to every open window. */
  constructor(tell: (news: News) => void) { this.#tell = tell; }

  get isBusy(): boolean { return this.#isBusy; }
  get title(): Said { return this.#title; }
  get line(): Said { return this.#line; }
  /** Why the last one failed. */ get problem(): unknown { return this.#problem; }
  /** For a page that has just been loaded: where to go, if it is over already. */
  get news(): News | null { return this.#end ?? (this.#isBusy ? { say: spoken(this.#line) } : null); }

  /** `run` says where the window goes afterwards. false: something else is still being done. */
  start(title: Said, line: Said, run: (say: (line: Said) => void) => Promise<News>): boolean {
    if (this.#isBusy) return false;
    [this.#isBusy, this.#title, this.#line, this.#end, this.#problem] = [true, title, line, null, null];
    const finish = (news: News): void => { this.#isBusy = false; this.#end = news; this.#tell(news); };
    // A moment later, so that the page that shows it is on its way before a disk keeps this program busy.
    setTimeout(() => {
      run((next) => { this.#line = next; this.#tell({ say: spoken(next) }); }).then(finish, (error: unknown) => { this.#problem = error; finish({ to: '/problem' }); });
    }, FIRST_MS);
    return true;
  }
}
const FIRST_MS = 150;
