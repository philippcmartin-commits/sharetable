import type { SharedRow } from '@toastable/shared';

interface Seen { /** What stood in it, without the addresses of files: those are others each time. */ text: string; revision: number; versions: Map<number, string> }
/** As many as somebody can take back. */ const MOST = 100;

/**
 * Whoever has only a link gets no number that counts how often a record was changed, because that would tell of changes in fields they don't see. They get a sealed
 * version, another one at each reading. The rest of the app compares numbers, so each record gets some here: another one as soon as something in it looks different.
 */
export class LinkVersions {
  readonly #seen = new Map<string, Seen>();
  /** `place`: the page and the part of it. Each shows other fields. */
  numbered({ version, ...record }: SharedRow, place: string): Omit<SharedRow, 'version'> {
    // It can't be changed here, so nobody asks which one it was.
    if (version === undefined) return record;
    const key = `${place} ${record.id}`;
    const text = JSON.stringify(record.fields, (name, value: unknown) => (name === 'url' && typeof value === 'string' && value.startsWith('/') ? '' : value));
    const before = this.#seen.get(key);
    const versions = before?.versions ?? new Map<number, string>();
    const revision = before === undefined ? 1 : before.text === text ? before.revision : before.revision + 1;
    versions.set(revision, version);
    for (const old of versions.keys()) { if (versions.size <= MOST) break; versions.delete(old); }
    this.#seen.set(key, { text, revision, versions });
    return { ...record, revision };
  }
  /** `revision` missing: the newest that was seen. undefined: it was never here, or that was too long ago. */
  of(recordId: string, place: string, revision?: number): string | undefined {
    const seen = this.#seen.get(`${place} ${recordId}`);
    return seen?.versions.get(revision ?? seen.revision);
  }
}
