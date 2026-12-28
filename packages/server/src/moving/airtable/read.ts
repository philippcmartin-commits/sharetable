import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PARCEL_LIMITS, phrase } from '@sharetable/shared';
import type { Parcel } from '@sharetable/shared';
import { Leftovers } from '../../data/moving/parcel/left.ts';
import { entriesOf } from '../reading/entries.ts';
import { MoveEnded } from '../../data/moving/progress.ts';
import type { Progress } from '../../data/moving/progress.ts';
import type { Room } from '../files/place.ts';
import { AirtableApi, AirtableTrouble, troubleIn } from './api.ts';
import type { Addresses, BaseThere } from './api.ts';
import { AirtableAutomations } from './automations/mcp.ts';
import { planAutomation } from './automations/plan.ts';
import { describedBase, describedTable, planTables } from './plan.ts';
import type { PlannedTable } from './plan.ts';
import { Files } from './records/files.ts';
import { People } from './records/people.ts';
import { readTable } from './records/table.ts';
import type { Token } from './token.ts';

interface ReadingBase { token: Token; baseId: string; timeZone: string; withComments: boolean; folder: Room; progress: Progress; addresses: Addresses; now: string }

/** Everything of one base as a parcel in `folder`. `parcel.json` comes last, so half a parcel is none. */
export async function readBase(reading: ReadingBase): Promise<void> {
  try { await read(reading); } catch (error) {
    const trouble = troubleIn(error);
    throw trouble instanceof AirtableTrouble ? new MoveEnded(trouble.problem) : trouble;
  }
}
async function read({ token, baseId, timeZone, withComments, folder, progress, addresses, now }: ReadingBase): Promise<void> {
  const left = new Leftovers();
  const api = new AirtableApi({ token, signal: progress.signal, addresses });
  const base = await baseThere(api, baseId);
  const { tables: described, counted: seen } = await api.tables(baseId, left);
  const planned = planTables(described, timeZone, left);
  sayAlways(left);
  const { automations, count } = await readAutomations(new AirtableAutomations(api.web, addresses.mcp), { baseId, planned, timeZone, now, left, progress });
  const [people, mostLinks, files] = [new People(), new Map<string, number>(), new Files(api.web, folder)];
  const tables: Parcel['tables'] = [];
  const counted = { ...seen, records: 0, files: 0, links: 0 };
  /** null: Airtable doesn't say. */ let comments: number | null = 0;
  for (const table of planned) {
    const { records, there, breaks } = await readTable(table, { api, baseId, folder, files, people, progress, left, readAt: now, withComments, mostLinks });
    tables.push(describedTable(table, records, { mostLinks, breaks, left }));
    counted.records += there.records;
    counted.files += there.files;
    counted.links += there.links;
    comments = comments === null || there.comments === null ? null : comments + there.comments;
  }
  if (!withComments && comments !== 0) {
    const why = comments === null ? phrase('Whoever started this left out the comments, so they are only in Airtable. It didn’t say how many there are') : phrase('Whoever started this left out the comments, so they are only in Airtable');
    left.add({ where: phrase('Comments', {}), what: 'value', how: 'missing', why, count: comments ?? 1 });
  }
  progress.check();
  await describe(folder, describedBase({ ...base, readAt: now }, {
    people: people.all, tables, automations, left: entriesOf(left, base.name), timeZone,
    counted: { ...counted, ...(comments === null ? {} : { comments }), ...(count === null ? {} : { automations: count }) },
  }));
}
/** Its name is only in the list of all bases. */
export async function baseThere(api: AirtableApi, baseId: string): Promise<BaseThere> {
  const found = (await api.bases()).find(({ id }) => id === baseId);
  if (!found) throw new AirtableTrouble('gone');
  return { id: found.id, name: found.name.trim().slice(0, 2000) || 'Airtable' }; // no text
}
/** What Airtable gives to no program. */
export function sayAlways(left: Leftovers): void {
  left.add({ where: phrase('Interfaces', {}), what: 'interface', how: 'missing', why: phrase('Airtable doesn’t give interfaces to other programs, so nobody can say whether there were any') });
  left.add({ where: phrase('Access', {}), what: 'other', how: 'missing', why: phrase('Airtable doesn’t give who may see and change what. In the new base that has to be set anew') });
  left.add({
    where: phrase('Default values', {}), what: 'other', how: 'missing',
    why: phrase('Airtable doesn’t say which fields begin with a value in a new record. Here each field has a “Default value” in its settings, which you can fill in again'),
  });
  left.add({ where: phrase('History', {}), what: 'other', how: 'missing', why: phrase('Airtable doesn’t give the history of records to other programs. Here it begins with the import') });
}

/** `count`: how many there are. null: nobody can say. */
interface AutomationsRead { automations: Parcel['automations']; count: number | null }
interface ReadingAutomations { baseId: string; planned: readonly PlannedTable[]; timeZone: string; now: string; left: Leftovers; progress: Progress }
async function readAutomations(from: AirtableAutomations, { baseId, planned, timeZone, now, left, progress }: ReadingAutomations): Promise<AutomationsRead> {
  const planning = { tables: planned, timeZone, now, left };
  let all;
  try { all = await from.list(baseId); } catch (error) {
    if (!isRefusal(error)) throw error;
    left.add({ where: phrase('Automations', {}), what: 'automation', how: 'missing', why: NO_AUTOMATIONS });
    return { automations: [], count: null };
  }
  const automations: Parcel['automations'] = [];
  for (const one of all.slice(0, MOST_AUTOMATIONS)) {
    progress.check();
    let whole = one.whole;
    // The list can be a short form, so each is asked for on its own.
    try { whole = await from.read(baseId, one.id); } catch (error) { if (!isRefusal(error)) throw error; }
    const planned = planAutomation({ ...one, whole }, planning);
    if (planned) automations.push(planned);
  }
  if (all.length > MOST_AUTOMATIONS) {
    left.add({ where: phrase('Automations', {}), what: 'automation', how: 'missing', why: phrase('A base takes {most} automations', { most: String(MOST_AUTOMATIONS) }), count: all.length - MOST_AUTOMATIONS });
  }
  return { automations, count: all.length };
}
const MOST_AUTOMATIONS = 5000;
export const NO_AUTOMATIONS = phrase('Airtable didn’t give the automations of this base to this token, so nobody can say whether there are any');
/** Without automations a base is still worth having. A server that doesn't answer is another matter: then the whole work can be tried again. */
export const isRefusal = (error: unknown): boolean => error instanceof AirtableTrouble && error.kind !== 'unreachable';

async function describe(folder: Room, parcel: Parcel): Promise<void> {
  let bytes = Buffer.from(JSON.stringify(parcel));
  // What didn't come along matters more than how it looked.
  if (bytes.length > PARCEL_LIMITS.describeBytes) bytes = Buffer.from(JSON.stringify({ ...parcel, left: parcel.left.map(({ original: _, ...one }) => one) }));
  if (bytes.length > PARCEL_LIMITS.describeBytes) throw new MoveEnded('broken');
  folder.take(bytes.length);
  await writeFile(join(folder.path, 'parcel.json'), bytes);
}
