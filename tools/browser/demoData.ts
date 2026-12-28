import type { BaseDescription, CreatedTable, NewLink } from '../../packages/shared/src/index.ts';
import type { Client } from './client.ts';

/** Everything here is invented. */
export const PEOPLE = [
  { email: 'ada@example.com', name: 'Ada Lund', password: 'seven green boats at noon' },
  { email: 'ben@example.com', name: 'Ben Okoye', password: 'eleven quiet lamps on ice' },
] as const;
const STATUS = [['Planned', 'blue'], ['In progress', 'yellow'], ['Waiting', 'orange'], ['Done', 'green'], ['Dropped', 'red']] as const;
const TAGS = [['Print', 'pink'], ['Web', 'teal'], ['Film', 'purple'], ['Audio', 'brown'], ['Event', 'blue']] as const;
const WORDS = ['Harbour', 'Lantern', 'Orchard', 'Copper', 'Winter', 'Pebble', 'Meadow', 'Signal', 'Velvet', 'Compass', 'Juniper', 'Marble'];
const THINGS = ['poster', 'booklet', 'landing page', 'trailer', 'podcast', 'exhibition', 'sign', 'catalogue', 'calendar', 'packaging'];

let state = 11;
/** The same numbers for the same record each time, so a test that fails can be repeated, also when several servers are filled at once. */
const beginWith = (index: number): void => { state = Math.imul(index + 1, 2654435761) >>> 0; };
const random = (max: number): number => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return Math.floor((state / 2 ** 32) * max); };
const pick = <T>(all: readonly T[]): T => all[random(all.length)] as T;
const options = (all: readonly (readonly [string, string])[]) => ({ options: all.map(([name, color], index) => ({ id: `sel${name.replace(/\W/g, '').padEnd(13, 'x').slice(0, 13)}${index}`, name, color })) });

export interface Demo { workspaceId: string; baseId: string; tables: { clients: CreatedTable; projects: CreatedTable }; /** The fields of the projects, by name. */ fields: ReadonlyMap<string, string>; benId: string }
/** One workspace, one base, two linked tables with nearly every type of field, and as many projects as asked for. */
export async function addDemoData(ada: Client, ben: Client, projectCount: number): Promise<Demo> {
  const { id: workspaceId } = await ada.send('POST', '/workspaces', { name: 'Studio North' });
  const { id: baseId } = await ada.send('POST', `/workspaces/${workspaceId}/bases`, { name: 'Productions', timeZone: 'Europe/Berlin' });
  const tables = `/bases/${baseId}/tables`;
  const field = (name: string, type: string, settings: unknown = {}) => ({ name, type, options: settings });
  const clients = await ada.send<CreatedTable>('POST', tables, { name: 'Clients', fields: [field('Name', 'text'), field('City', 'text'), field('Email', 'email'), field('Website', 'url'), field('Phone', 'phone')] });
  const projects = await ada.send<CreatedTable>('POST', tables, {
    name: 'Projects', description: 'Everything that is being made at the moment.',
    fields: [
      field('Title', 'text'), field('Status', 'singleSelect', options(STATUS)), field('Tags', 'multiSelect', options(TAGS)), field('Client', 'link', { tableId: clients.id, single: true }),
      field('Budget', 'currency', { precision: 2, symbol: '€' }), field('Hours', 'number', { precision: 1 }), field('Progress', 'percent', { precision: 0 }), field('Start', 'date', { format: 'local' }),
      field('End', 'date', { format: 'friendly' }), field('Meeting', 'dateTime', { format: 'european', hour12: false, timeZone: null }), field('Length', 'duration', { format: 'h:mm' }), field('Rating', 'rating', { max: 5 }),
      field('Approved', 'checkbox'), field('Lead', 'singleUser'), field('Team', 'multiUser'), field('Files', 'attachment'), field('Notes', 'longText', { rich: true }), field('Number', 'autonumber'),
    ],
  });
  const add = (table: CreatedTable, name: string, type: string, settings: unknown) => ada.send('POST', `${tables}/${table.id}/fields`, field(name, type, settings));
  await add(projects, 'Cost per hour', 'formula', { formula: 'IF({Hours}, {Budget} / {Hours})', format: { type: 'currency', options: { precision: 2, symbol: '€' } } });
  const base = await ada.send<BaseDescription>('GET', `/bases/${baseId}`);
  const idOf = (table: string, name: string) => base.tables.find((one) => one.name === table)?.fields.find((one) => one.name === name)?.id;
  await add(projects, 'Client city', 'lookup', { linkFieldId: idOf('Projects', 'Client'), targetFieldId: idOf('Clients', 'City') });
  await add(clients, 'Total budget', 'rollup', { linkFieldId: idOf('Clients', 'Projects'), targetFieldId: idOf('Projects', 'Budget'), formula: 'SUM(values)', format: { type: 'currency', options: { precision: 0, symbol: '€' } } });
  await add(projects, 'Changed', 'modifiedTime', { withTime: true, watchedFieldIds: null });

  const me = await ada.send<{ user: { id: string } }>('GET', '/session');
  const { secret } = await ada.send<NewLink>('POST', '/users/invites', { email: PEOPLE[1].email });
  await ben.send('POST', '/invites/accept', { secret, name: PEOPLE[1].name, password: PEOPLE[1].password });
  const other = await ben.send<{ user: { id: string } }>('GET', '/session');
  await ada.send('PUT', `/bases/${baseId}/access`, { principal: { type: 'user', id: other.user.id }, scope: { level: 'base', id: baseId }, role: 'editor' });

  const clientIds = await addRecords(ada, `${tables}/${clients.id}`, Math.max(40, Math.ceil(projectCount / 100)), (index) => {
    const name = `${WORDS[index % 12]} ${pick(['& Co', 'House', 'Works', 'Collective'])} ${index + 1}`;
    return { Name: name, City: pick(['Bremen', 'Lisbon', 'Oslo', 'Ghent', 'Turin']), Email: `hello${index + 1}@example.com`, Website: `https://example.com/${index + 1}`, Phone: `+49 30 555 ${String(1000 + index)}` };
  });
  const day = (from: number, span: number) => new Date(Date.UTC(2026, 0, 1 + from + random(span))).toISOString().slice(0, 10);
  await addRecords(ada, `${tables}/${projects.id}`, projectCount, (index) => {
    const start = day(0, 360);
    return {
      Title: `${pick(WORDS)} ${pick(THINGS)} ${index + 1}`, Status: pick(STATUS)[0], ...(random(3) ? { Tags: [...new Set([pick(TAGS)[0], pick(TAGS)[0]])] } : {}), Client: [pick(clientIds)],
      Budget: random(90_000) / 4, Hours: random(800) / 2, Progress: random(101) / 100, Start: start, ...(random(4) ? { End: new Date(Date.parse(start) + random(60) * 86_400_000).toISOString().slice(0, 10) } : {}),
      ...(random(3) ? {} : { Meeting: `${day(0, 360)}T${String(8 + random(9)).padStart(2, '0')}:30:00.000Z` }), Length: random(600) * 60, ...(random(3) ? { Rating: 1 + random(5) } : {}), ...(random(2) ? { Approved: true } : {}),
      Lead: random(2) ? me.user.id : other.user.id, ...(random(4) ? {} : { Team: [me.user.id, other.user.id] }), ...(random(5) ? {} : { Notes: `**${pick(WORDS)}** needs a second look.\n\n- ${pick(THINGS)}\n- ${pick(THINGS)}` }),
    };
  });
  const described = await ada.send<BaseDescription>('GET', `/bases/${baseId}`);
  const fields = new Map(described.tables.find(({ id }) => id === projects.id)?.fields.map(({ id, name }) => [name, id]));
  return { workspaceId, baseId, tables: { clients, projects }, fields, benId: other.user.id };
}
async function addRecords(client: Client, table: string, count: number, make: (index: number) => Record<string, unknown>): Promise<string[]> {
  const ids: string[] = [];
  for (let from = 0; from < count; from += 50) {
    const records = Array.from({ length: Math.min(50, count - from) }, (_, index) => { beginWith(from + index); return { fields: make(from + index) }; });
    ids.push(...(await client.send<{ records: { id: string }[] }>('POST', `${table}/records`, { records, convertText: true })).records.map((record) => record.id));
  }
  return ids;
}
