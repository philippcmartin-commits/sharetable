import { AppError, keptReleasesSchema, phrase } from '@toastable/shared';
import type { KeptReleases, UpdatesAnswer } from '@toastable/shared';
import { WebClient } from '../moving/web/client.ts';
import type { WebOptions } from '../moving/web/client.ts';
import { WebProblem } from '../moving/web/problem.ts';
import type { Installing } from './installing.ts';
import { pageOf } from './project.ts';
import type { Project } from './project.ts';
import { newerThan, releasesIn } from './releases.ts';
import type { Release } from './releases.ts';

/** Tests have a GitHub of their own, and must never ask the real one. */
export interface UpdateAddresses { api: string; /** Where the files of a release are. */ files: string; web: Pick<WebOptions, 'hosts' | 'allowed' | 'resolve' | 'ca' | 'limits'> }
export const GITHUB: UpdateAddresses = {
  api: 'https://api.github.com', files: 'https://github.com',
  // GitHub hands the files of a release on to the last two.
  web: { hosts: ['api.github.com', 'github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com'] },
};
/** Somebody waits in front of the screen, and a list of versions is small. */
const LIMITS = { answerBytes: 2_000_000, answerSeconds: 15 };
const RELEASES_READ = 20;

const HOUR = 3_600_000;

interface UpdatesOptions {
  /** null: this copy doesn't say where the project lies. Then nobody is ever asked. */ project: Project | null;
  /** The version that runs. */ installed: string;
  addresses: UpdateAddresses; clock(): number;
  /** The setting. Asked each time. */ isOn(): boolean;
  /** A copy that was just restored does nothing by itself. */ isPaused(): boolean;
  /** Survives a restart, or each start would ask again. */ read(): unknown; write(value: KeptReleases): void;
  /** null: nothing can be installed by a click here. */ installing?: Installing | null;
}

/** Looks whether there is a newer version, and says so to `Installing` if somebody wants it. Looking only reads one list, and the request says nothing about this installation. */
export class Updates {
  readonly #options: UpdatesOptions;
  readonly #ended = new AbortController();
  #going: Promise<void> | null = null;
  constructor(options: UpdatesOptions) { this.#options = options; }

  get answer(): UpdatesAnswer {
    const { project, installed, isOn, installing } = this.#options;
    if (!project) return { isPossible: false };
    const [last, on] = [this.#last(project), isOn()];
    return {
      isPossible: true, isOn: on, installed, project: pageOf(project), lookedAt: last?.lookedAt ?? null, isFailed: last !== null && last.lookedAt !== last.triedAt,
      newer: on && last ? newerThan(installed, last.releases, project) : [], install: installing?.state ?? null,
    };
  }

  /** Once a day, and after an hour if nothing came. Called every few minutes. */
  async round(): Promise<void> {
    const { project, isOn, isPaused, clock } = this.#options;
    if (!project || !isOn() || isPaused()) return;
    const last = this.#last(project);
    const since = last ? clock() - Date.parse(last.triedAt) : Infinity;
    // Below 0: the clock was set back since then.
    if (since >= 0 && since < (last?.lookedAt === last?.triedAt ? 24 * HOUR : HOUR)) return;
    await this.#look(project);
  }

  async lookNow(): Promise<UpdatesAnswer> {
    const { project, isOn } = this.#options;
    if (!project) throw new AppError('conflict', phrase('This copy of Toastable doesn\'t say where the project lies.'));
    if (!isOn()) throw new AppError('conflict', phrase('Looking for newer versions is switched off.'));
    await this.#look(project);
    return this.answer;
  }
  /** Only a version that the project has announced. `noted`: writes down who wanted it, before anything happens. */
  install(version: string, noted: () => void = () => {}): UpdatesAnswer {
    const { installing } = this.#options;
    const { answer } = this;
    if (!installing) throw new AppError('conflict', phrase('This copy of Toastable can\'t install a newer version by itself.'));
    if (!answer.isPossible || !answer.newer.some((one) => one.version === version)) throw new AppError('conflict', phrase('This version isn\'t known here. Look for newer versions first.'));
    installing.begin(version, noted);
    return this.answer;
  }
  /** Ends a request that is on its way. */
  async close(): Promise<void> { this.#ended.abort(new Error('The server stops')); await Promise.all([this.#going, this.#options.installing?.close()]); }

  /** Several people at once are one request. */
  #look(project: Project): Promise<void> {
    this.#going ??= this.#ask(project).finally(() => { this.#going = null; });
    return this.#going;
  }
  async #ask(project: Project): Promise<void> {
    const { clock, isOn, write } = this.#options;
    const triedAt = new Date(clock()).toISOString();
    const releases = await this.#releases(project);
    // Switched off meanwhile: as if nobody had asked.
    if (this.#ended.signal.aborted || !isOn()) return;
    const last = this.#last(project);
    write({ project: pageOf(project), triedAt, lookedAt: releases ? triedAt : last?.lookedAt ?? null, releases: releases ?? last?.releases ?? [] });
  }
  /** null: nothing that could be read. No connection is nothing that anybody has to be told about, the page says when it last worked. */
  async #releases({ owner, name }: Project): Promise<Release[] | null> {
    const { api, web } = this.#options.addresses;
    const client = new WebClient({ ...web, limits: { ...LIMITS, ...web.limits }, perSecond: 1, signal: this.#ended.signal });
    try {
      const { status, value } = await client.json(`${api}/repos/${owner}/${name}/releases?per_page=${RELEASES_READ}`, { headers: { accept: 'application/vnd.github+json' }, patienceSeconds: 0 });
      return status === 200 ? releasesIn(value) : null;
    } catch (error) {
      if (error instanceof WebProblem || this.#ended.signal.aborted) return null;
      throw error;
    }
  }
  /** What was kept about another project is worth nothing. */
  #last(project: Project): KeptReleases | null {
    const parsed = keptReleasesSchema.safeParse(this.#options.read());
    return parsed.success && parsed.data.project === pageOf(project) ? parsed.data : null;
  }
}
