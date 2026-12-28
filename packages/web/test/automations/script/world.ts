import type { TableDescription, ViewDescription } from '@sharetable/shared';
import { Reading } from '../../../src/automations/script/code/Reading.ts';
import { treeOf } from '../../../src/automations/script/code/nodes.ts';
import { offersAt } from '../../../src/automations/script/code/offers.ts';
import type { Offer } from '../../../src/automations/script/code/offers.ts';
import { problemsIn } from '../../../src/automations/script/code/problems.ts';
import type { World } from '../../../src/automations/script/code/world.ts';
import { base } from '../invented.ts';

/** Projects and Clients of the invented base, with views, and a step with inputs, a secret and outputs. */
const view = (id: string, name: string): ViewDescription => ({ id, name, personal: false, locked: false, revision: 'r', state: 'complete', config: null }) as unknown as ViewDescription;
const VIEWS: Record<string, ViewDescription[]> = { Projects: [view('viwOpen', 'Open ones'), view('viwAll', 'Everything')], Clients: [view('viwCity', 'By city')] };
const tables = base.tables.map((table): TableDescription => ({ ...table, views: VIEWS[table.name] ?? [] }));
export const world: World = { tables, inputs: ['recordId', 'note'], secrets: ['MAIL_KEY'], outputs: [{ name: 'total', type: 'number' }] };

export const reading = (code: string, around: World = world): Reading => new Reading(treeOf(code), code, around);
/** The names offered where the "|" stands. null: none. */
export function offered(marked: string, isAsked = false): string[] | null {
  const at = marked.indexOf('|');
  return offersAt(reading(marked.replace('|', '')), at, isAsked)?.offers.map(({ label }) => label) ?? null;
}
export function offer(marked: string, label: string): Offer & { from: number } {
  const at = marked.indexOf('|');
  const found = offersAt(reading(marked.replace('|', '')), at, true);
  const one = found?.offers.find((each) => each.label === label);
  if (!found || !one) throw new Error(`"${label}" isn't offered, only ${found?.offers.map((each) => each.label).join(', ') ?? 'nothing'}`);
  return { ...one, from: found.from };
}
/** Each problem as "level: marked code: first sentence". */
export const seen = (code: string, around: World = world): string[] => problemsIn(reading(code, around)).map(({ from, to, level,
  text }) => `${level}: ${code.slice(from, to)}: ${text.split(/(?<=\w["']?\.) /)[0] ?? ''}`);
export const PROJECT_FIELDS = ['Title', 'Status', 'Budget', 'Due', 'Client', 'Paid', 'Client city', 'Go'];
export const WRITABLE = ['Title', 'Status', 'Budget', 'Due', 'Client', 'Paid'];
export const CLIENT_FIELDS = ['Name', 'City', 'Projects'];
