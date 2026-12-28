import type { Id } from '@sharetable/shared';
import { inPassingTransaction } from '../../../db/open.ts';
import type { Database } from '../../../db/open.ts';
import type { LinkField } from '../../memory/schema.ts';
import { prepared } from '../../memory/statements.ts';
import { Pace } from '../pace.ts';
import type { Progress } from '../progress.ts';

type RecordId = Id<'record'>;
/** The rows of one link become the rows of another, which always owns them. `mine` and `theirs`: which records take the places of the old ones, on the side of the field and on the other. */
interface LinkCopy { from: LinkField; to: Id<'field'>; mine(old: RecordId): RecordId; theirs(old: RecordId): RecordId }

/** So many are put in order before they are saved. IDs are random: one after the other, each would change another part of the file. */
const TOGETHER = 5000;
const READ = `SELECT l.from_record_id, l.to_record_id, l.from_position, l.to_position FROM links l
  JOIN records f ON f.id = l.from_record_id AND f.deleted_at IS NULL JOIN records t ON t.id = l.to_record_id AND t.deleted_at IS NULL
  WHERE l.link_field_id = ? AND (l.from_record_id, l.to_record_id) > (?, ?) ORDER BY l.from_record_id, l.to_record_id LIMIT ?`;
/** A record can be deleted for good while this goes on. */
const WRITE = `INSERT INTO links (link_field_id, from_record_id, to_record_id, from_position, to_position) SELECT ?1, ?2, ?3, ?4, ?5
  WHERE EXISTS (SELECT 1 FROM records WHERE id = ?2) AND EXISTS (SELECT 1 FROM records WHERE id = ?3)`;

/** Links to and from records in the trash don't come along: when such a record comes back, only its old links do. */
export async function copyLinks(db: Database, still: Database, { from, to, mine, theirs }: LinkCopy, progress: Progress): Promise<void> {
  const isOwner = from.options.side === 'from';
  const owner = isOwner ? from.id : from.options.reverseFieldId;
  if (owner === null) return;
  const [reading, writing] = [new Pace(1000, TOGETHER, 200), new Pace(500, TOGETHER, 200)];
  for (let [lastFrom, lastTo] = ['', '']; ;) {
    progress.check();
    const rows = await reading.piece((size) => prepared(still, READ).all(owner, lastFrom, lastTo, size));
    const last = rows.at(-1);
    if (!last) return;
    [lastFrom, lastTo] = [String(last['from_record_id']), String(last['to_record_id'])];
    const copies = rows.map((row) => {
      const [one, other] = [row['from_record_id'] as RecordId, row['to_record_id'] as RecordId];
      const [place, otherPlace] = [Number(row['from_position']), Number(row['to_position'])];
      return isOwner ? { mine: mine(one), theirs: theirs(other), place, otherPlace } : { mine: mine(other), theirs: theirs(one), place: otherPlace, otherPlace: place };
    }).sort((one, other) => (one.mine < other.mine ? -1 : Number(one.mine > other.mine)));
    for (let at = 0; at < copies.length;) {
      progress.check();
      at += await writing.piece((size) => {
        const some = copies.slice(at, at + size);
        inPassingTransaction(db, () => { for (const one of some) prepared(db, WRITE).run(to, one.mine, one.theirs, one.place, one.otherPlace); });
        return some.length;
      });
    }
  }
}
