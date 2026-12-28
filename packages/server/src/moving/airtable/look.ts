import { phrase, toldLeft } from '@sharetable/shared';
import type { AirtableLook, LeftOut, Parcel } from '@sharetable/shared';
import { Leftovers } from '../../data/moving/parcel/left.ts';
import { AirtableApi, RECORDS_PER_PAGE, REQUESTS_PER_SECOND } from './api.ts';
import type { Addresses } from './api.ts';
import { AirtableAutomations } from './automations/mcp.ts';
import { planAutomation } from './automations/plan.ts';
import { configIn } from './automations/shape.ts';
import { describedBase, describedTable, planTables } from './plan.ts';
import { baseThere, isRefusal, NO_AUTOMATIONS, sayAlways } from './read.ts';
import type { Token } from './token.ts';

/** Somebody waits in front of the screen. */
export const PATIENCE_SECONDS = 20;

interface Looking {
  token: Token; baseId: string; timeZone: string; addresses: Addresses; signal: AbortSignal; now: string;
  /** What unpacking would say about the tables and fields. */ check(parcel: Parcel): Promise<{ left: LeftOut[]; more: number }>;
}
/** What would come along and what wouldn't. Reads the tables and the list of automations, and not a single record. */
export async function lookAtBase({ token, baseId, timeZone, addresses, signal, now, check }: Looking): Promise<AirtableLook> {
  const left = new Leftovers();
  const api = new AirtableApi({ token, signal, addresses, patienceSeconds: PATIENCE_SECONDS });
  const rights = await api.rights();
  const base = await baseThere(api, baseId);
  const planned = planTables((await api.tables(baseId, left)).tables, timeZone, left);
  sayAlways(left);
  let automations: AirtableLook['automations'] = null;
  try {
    const all = await new AirtableAutomations(api.web, addresses.mcp, PATIENCE_SECONDS).list(baseId);
    // Only for the report: a list in a short form has no steps, and then the import says more.
    for (const one of all) if (configIn(one.whole)) planAutomation(one, { tables: planned, timeZone, now, left });
    automations = all.length;
  } catch (error) {
    if (!isRefusal(error)) throw error;
    left.add({ where: phrase('Automations', {}), what: 'automation', how: 'missing', why: NO_AUTOMATIONS });
  }
  const said = await check(describedBase({ ...base, readAt: now }, { people: [], automations: [], left: left.entries, timeZone, tables: planned.map((table) => describedTable(table, 0)) }));
  return {
    base, tables: planned.map(({ there, fields, views }) => ({ name: there.name, fields: fields.length, views: views.length })), automations,
    mayRead: rights, recordsPerSecond: REQUESTS_PER_SECOND * RECORDS_PER_PAGE, commentedPerSecond: REQUESTS_PER_SECOND, left: said.left.map(toldLeft), more: said.more + left.more,
  };
}
