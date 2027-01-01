import { mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { AppError, phrase } from '@toastable/shared';
import type { InstallState, InstallTrouble } from '@toastable/shared';
import { WebClient } from '../moving/web/client.ts';
import type { Project } from './project.ts';
import { NotSigned, RELEASE_FILE, readRelease } from './signed.ts';
import type { Pack } from './signed.ts';
import type { UpdateAddresses } from './updates.ts';

/** The program that started this server and can put another version in its place (`packages/setup`). */
export interface Installer {
  /** Where it looks for what was downloaded. */ folder: string;
  /** An update that failed before this server started. */ failed: { version: string; said: string } | null;
  /** From here on it does everything itself, and asks this server to stop. false: nobody listens. */ ask(version: string): boolean;
  /** It didn't work, and this server goes on. */ whenRefused(tell: (version: string, said: string) => void): void;
}
interface InstallingOptions { project: Project; keys: readonly string[]; addresses: UpdateAddresses; installer: Installer; /** For tests. */ system?: string }

/** The signed file is small, whatever somebody puts in its place. */
const MOST_RELEASE = 100_000;
/** Somebody waits in front of the screen. */
const PATIENCE_SECONDS = 60;
class Trouble extends Error {
  readonly kind: InstallTrouble;
  constructor(kind: InstallTrouble, said = '') { super(said); this.kind = kind; }
}

/** Also over a slow line. Somebody in between who sends a byte now and then could keep the button busy for ever. */
const LONGEST_LOAD_MS = 60 * 60_000;

/**
 * Downloads a version and hands it to the program that keeps this server running (decision 040). It checks the signature and the content, so that people hear at once what is
 * wrong, but that is no protection: the other program checks everything again and believes nothing that is said here.
 */
export class Installing {
  readonly #options: InstallingOptions;
  readonly #ended = new AbortController();
  #doing: { version: string; step: 'loading' | 'installing'; pack: Pack | null } | null = null;
  #failed: InstallState['failed'];
  #going: Promise<void> | null = null;
  constructor(options: InstallingOptions) {
    this.#options = options;
    const { failed } = options.installer;
    this.#failed = failed && { ...failed, trouble: 'notTaken' };
    options.installer.whenRefused((version, said) => { this.#fail(version, new Trouble('notTaken', said)); });
  }

  get state(): InstallState {
    const doing = this.#doing;
    return { doing: doing && { version: doing.version, step: doing.step, part: doing.step === 'installing' ? 1 : this.#part(doing.pack) }, failed: this.#failed };
  }
  /** Goes on after the answer: a slow line takes minutes. */
  begin(version: string, noted: () => void = () => {}): void {
    if (this.#doing) throw new AppError('conflict', phrase('An update is being installed already.'));
    noted();
    this.#doing = { version, step: 'loading', pack: null };
    this.#failed = null;
    this.#going = this.#bring(version).catch((error: unknown) => { this.#fail(version, error); });
  }
  async close(): Promise<void> { this.#ended.abort(new Error('The server stops')); await this.#going; }

  async #bring(version: string): Promise<void> {
    const { project, keys, addresses: { files, web }, installer, system = `${process.platform}-${process.arch}` } = this.#options;
    const client = new WebClient({ ...web, limits: { patienceSeconds: PATIENCE_SECONDS, ...web.limits }, perSecond: 1, signal: AbortSignal.any([this.#ended.signal, AbortSignal.timeout(LONGEST_LOAD_MS)]) });
    const at = (file: string): string => `${files}/${project.owner}/${project.name}/releases/download/v${version}/${file}`;
    rmSync(installer.folder, { recursive: true, force: true });
    mkdirSync(installer.folder, { recursive: true });
    const list = join(installer.folder, RELEASE_FILE);
    await client.save(at(RELEASE_FILE), list, MOST_RELEASE);
    const release = readRelease(readFileSync(list, 'utf8'), keys);
    // An older one, with the name of this one.
    if (release.version !== version) throw new NotSigned(`It is signed as version ${release.version}`); // no text
    const pack = release.packs.get(system);
    if (!pack) throw new Trouble('notForThisSystem', system);
    this.#doing = { version, step: 'loading', pack };
    const { size, sha256 } = await client.save(at(pack.file), join(installer.folder, pack.file), pack.size);
    if (size !== pack.size || sha256 !== pack.sha256) throw new NotSigned('The file is another one than the signed one'); // no text
    this.#doing = { version, step: 'installing', pack };
    if (!installer.ask(version)) throw new Trouble('notTaken', 'The program that keeps Toastable running doesn\'t answer'); // no text
  }
  #fail(version: string, error: unknown): void {
    this.#doing = null;
    if (this.#ended.signal.aborted) return;
    const trouble = error instanceof Trouble ? error.kind : error instanceof NotSigned ? 'notSigned' : 'notLoaded';
    this.#failed = { version, trouble, said: error instanceof Error ? error.message : String(error) };
    try { rmSync(this.#options.installer.folder, { recursive: true, force: true }); } catch { /* It goes with the next one. */ }
  }
  #part(pack: Pack | null): number {
    if (!pack) return 0;
    try { return Math.min(1, statSync(join(this.#options.installer.folder, pack.file)).size / pack.size); } catch { return 0; }
  }
}
