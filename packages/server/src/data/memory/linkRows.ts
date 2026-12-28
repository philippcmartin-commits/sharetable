import type { Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import type { LinkField } from './schema.ts';
import { prepared } from './statements.ts';

/**
 * The only place that knows how a link field maps to the rows of `links`: the field with side "from" owns them,
 * its reverse field reads the same rows from the other end. Everybody else says "mine" and "theirs".
 */
interface Side { owner: Id<'field'>; sql: typeof FROM }
const statements = (mine: 'from' | 'to', theirs: 'from' | 'to') => ({
  /** Few records are in the trash. Looking each linked one up instead takes six times as long in a large table. */
  ofTable: `SELECT ${mine}_record_id AS mine, ${theirs}_record_id AS theirs FROM links
    WHERE link_field_id = ? AND ${theirs}_record_id NOT IN (SELECT id FROM records WHERE deleted_at IS NOT NULL) ORDER BY ${mine}_position, ${theirs}_record_id`,
  ofRecord: `SELECT ${theirs}_record_id AS theirs, ${mine}_position AS position FROM links WHERE link_field_id = ? AND ${mine}_record_id = ? ORDER BY ${mine}_position, ${theirs}_record_id`,
  /** Without those in the trash. */
  liveOfRecord: `SELECT ${theirs}_record_id AS theirs FROM links JOIN records r ON r.id = ${theirs}_record_id
    WHERE link_field_id = ? AND ${mine}_record_id = ? AND r.deleted_at IS NULL ORDER BY ${mine}_position, ${theirs}_record_id`,
  last: `SELECT max(${theirs}_position) AS position FROM links WHERE link_field_id = ? AND ${theirs}_record_id = ?`,
  insert: `INSERT INTO links (link_field_id, ${mine}_record_id, ${theirs}_record_id, ${mine}_position, ${theirs}_position) VALUES (?, ?, ?, ?, ?)`,
  position: `SELECT ${mine}_position AS position FROM links WHERE link_field_id = ? AND ${mine}_record_id = ? AND ${theirs}_record_id = ?`,
  move: `UPDATE links SET ${mine}_position = ? WHERE link_field_id = ? AND ${mine}_record_id = ? AND ${theirs}_record_id = ?`,
  /** Of several links in a cell that takes one, the one made last stays. */
  keepLast: `DELETE FROM links WHERE link_field_id = ?1 AND EXISTS (SELECT 1 FROM records r WHERE r.id = links.${theirs}_record_id AND r.deleted_at IS NULL)
    AND EXISTS (SELECT 1 FROM links o JOIN records r ON r.id = o.${theirs}_record_id AND r.deleted_at IS NULL WHERE o.link_field_id = ?1 AND o.${mine}_record_id = links.${mine}_record_id
      AND (o.${mine}_position, o.${theirs}_record_id) > (links.${mine}_position, links.${theirs}_record_id))`,
  remove: `DELETE FROM links WHERE link_field_id = ? AND ${mine}_record_id = ? AND ${theirs}_record_id = ?`,
});
const FROM = statements('from', 'to');
const TO = statements('to', 'from');

export function sideOf(field: LinkField): Side {
  if (field.options.side === 'from') return { owner: field.id, sql: FROM };
  if (field.options.reverseFieldId === null) throw new Error(`Link field ${field.id} has side "to" and no owner`);
  return { owner: field.options.reverseFieldId, sql: TO };
}

export interface LinkRow { id: Id<'record'>; position: number }
/** What this record is linked to through the field, in order. Rows to records in the trash are included. */
export function linkRows(db: Database, field: LinkField, recordId: Id<'record'>): LinkRow[] {
  const { owner, sql } = sideOf(field);
  return prepared(db, sql.ofRecord).all(owner, recordId).map((row) => ({ id: row['theirs'] as Id<'record'>, position: Number(row['position']) }));
}
/** As in its cell, for whoever looks at single records of a table that isn't in memory. */
export function linkedTo(db: Database, field: LinkField, recordId: Id<'record'>): Id<'record'>[] {
  const { owner, sql } = sideOf(field);
  return prepared(db, sql.liveOfRecord).all(owner, recordId).map((row) => row['theirs'] as Id<'record'>);
}
/** All links of a field in the order they have in each cell. Those to records in the trash are left out. */
export function linksOfField(db: Database, field: LinkField): { mine: Id<'record'>; theirs: Id<'record'> }[] {
  const { owner, sql } = sideOf(field);
  return prepared(db, sql.ofTable).all(owner) as { mine: Id<'record'>; theirs: Id<'record'> }[];
}
type Cells = Map<Id<'record'>, Id<'record'>[]>;
/** The cells of a link field and of its other side, by record, from one look at their rows. That takes a third of the time of two in their order. */
export function linkCells(db: Database, field: LinkField): (one: LinkField) => Cells {
  const { owner } = sideOf(field);
  const sides = { from: new Map<Id<'record'>, { id: Id<'record'>; position: number }[]>(), to: new Map<Id<'record'>, { id: Id<'record'>; position: number }[]>() };
  const put = (side: 'from' | 'to', mine: Id<'record'>, id: Id<'record'>, position: number): void => { const cell = sides[side].get(mine); if (cell) cell.push({ id, position }); else sides[side].set(mine, [{ id, position }]); };
  for (const row of prepared(db, `SELECT from_record_id, to_record_id, from_position, to_position FROM links WHERE link_field_id = ?
    AND from_record_id NOT IN (SELECT id FROM records WHERE deleted_at IS NOT NULL) AND to_record_id NOT IN (SELECT id FROM records WHERE deleted_at IS NOT NULL)`).all(owner)) {
    const [from, to] = [row['from_record_id'] as Id<'record'>, row['to_record_id'] as Id<'record'>];
    put('from', from, to, Number(row['from_position']));
    put('to', to, from, Number(row['to_position']));
  }
  const inOrder = (cell: { id: Id<'record'>; position: number }[]): Id<'record'>[] =>
    (cell.length === 1 ? cell : cell.sort((a, b) => a.position - b.position || (a.id < b.id ? -1 : 1))).map(({ id }) => id);
  return (one) => new Map([...sides[one.options.side]].map(([id, cell]) => [id, inOrder(cell)]));
}
/** Records that link to this one through a field that has no reverse field. */
export function rowsTo(db: Database, field: LinkField, target: Id<'record'>): Id<'record'>[] {
  return prepared(db, 'SELECT from_record_id FROM links WHERE link_field_id = ? AND to_record_id = ? ORDER BY from_record_id').all(sideOf(field).owner, target).map((row) => row['from_record_id'] as Id<'record'>);
}
