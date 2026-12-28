import type { Changes } from './feed.ts';
import type { Connection } from './connection.ts';
import type { Described } from './describe.ts';
import type { Rights } from './rights.ts';

interface Seen { connection: Connection; rights: Rights; /** The rights are those of the last time. */ isSame: boolean; /** As `Watch.about`, now. */ about: Described | null; changes: Changes | null }
/** `records`: what the client has to fetch again because more than records changed. `interfaces`: also their list and the open page. */
interface ToFetch { records: 'access' | 'structure' | null; interfaces: boolean }

/** Whoever notices no difference hears nothing. */
export function whatToFetch({ connection: { watch, accessChanged, rights: before }, rights, isSame, about, changes }: Seen): ToFetch {
  const only = (records: ToFetch['records']): ToFetch => ({ records, interfaces: false });
  if (accessChanged || rights.who !== before.who) return only('access');
  if (!watch || !about) return only(null);
  const known = watch.about;
  // The base went to the trash, or the role in it or on its last interface was taken away.
  if ((about.base === null && known.base !== null) || (about.list === null && known.list !== null)) return only('access');
  const isOtherPage = [...about.open].some(([page, now]) => now !== known.open.get(page));
  const isOther = about.base !== known.base || (isOtherPage && changes?.structure === true);
  if (isOther && !changes?.structure) return only('access');
  // Whoever comes back to a base fetches everything in it anyway.
  const interfaces = (about.list !== known.list && !(isOther && known.list === null)) || (isOtherPage && !isOther);
  if (isOther) return { records: 'structure', interfaces };
  // This includes a page that shows something else since it was published again.
  if (!isSame) return only('access');
  return { records: changes && [...changes.converted].some((id) => rights.tables.has(id)) ? 'structure' : null, interfaces };
}
