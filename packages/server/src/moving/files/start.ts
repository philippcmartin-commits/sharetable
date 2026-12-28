import { join } from 'node:path';
import { AppError } from '@sharetable/shared';
import type { Id, StartImport } from '@sharetable/shared';
import type { Moving } from '../../data/moving/moving.ts';
import { MoveEnded } from '../../data/moving/progress.ts';
import { planTables } from '../csv/plan.ts';
import { writeCsvParcel } from '../csv/write.ts';
import { unzipParcel } from '../zip/parcel.ts';
import type { Draft, DraftKey, Drafts } from './drafts.ts';

interface Starting { moving: Moving; drafts: Drafts; now(): string }
interface Wish { body: StartImport; /** Whether the person may make a base there. */ need(): void; mayMatch(userId: Id<'user'>): boolean }

/** Makes a base of the files. If it is refused, the import is still there and can be started again. */
export function startImport({ moving, drafts, now }: Starting, key: DraftKey, { body, need, mayMatch }: Wish): Promise<Id<'move'>> {
  return drafts.inTurn(key, async (draft) => {
    const { room, workspaceId, owner: userId } = draft;
    const { from, name, people } = zipIn(draft, body, mayMatch) ?? csvIn(draft, body, now());
    const { id } = moving.unpack({ from, name, people, workspaceId, userId, need, over: () => room.leave() });
    drafts.letGo(draft);
    return id;
  });
}
type Source = Pick<Parameters<Moving['unpack']>[0], 'from' | 'name' | 'people'>;

function zipIn({ files, room }: Draft, { name, tables, matchPeople }: StartImport, mayMatch: Wish['mayMatch']): Source | null {
  const [file] = files;
  if (file?.kind !== 'parcel') return null;
  if (tables) throw new AppError('invalidRequest', 'A parcel has its own tables', { path: ['tables'] });
  return {
    name: name ?? null, people: matchPeople ? { match: 'email', mayMatch } : { match: 'names' },
    async from(progress) {
      const folder = join(room.path, 'parcel');
      if (file.parcel.bytes > room.free) throw new MoveEnded('noSpace');
      await unzipParcel(file.parcel, folder, (bytes) => { progress.check(); room.take(bytes); });
      // Its files are copied once more on the way into the base, so now is the time to make room.
      await room.drop(file.path, file.size);
      return folder;
    },
  };
}
function csvIn({ files, room, owner }: Draft, body: StartImport, now: string): Source {
  const sources = files.flatMap(({ number, filename, path, ...file }) => (file.kind === 'csv' ? [{ file: number, filename, path, look: file.look }] : []));
  if (sources.length === 0) throw new AppError('invalidRequest', 'There is no file in this import yet');
  const tables = planTables(sources, body.tables);
  const name = body.name ?? tables[0]!.name;
  return {
    name, people: { match: 'same' },
    from: (progress) => writeCsvParcel({ room, tables, sources, base: { name, timeZone: body.timeZone ?? 'UTC' }, by: owner, now, progress }),
  };
}
