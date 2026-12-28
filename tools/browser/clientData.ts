import { crc32, deflateSync } from 'node:zlib';
import type { BaseDescription, CreatedTable, NewLink } from '../../packages/shared/src/index.ts';
import { readProject } from '../files.ts';
import { Client } from './client.ts';
import type { Site } from './stage.ts';

/** Two clients and a person of each. Invented, like everything here. */
export const MIA = { email: 'mia@example.com', name: 'Mia Falk', password: 'four copper kettles singing' } as const;
export const NOA = { email: 'noa@example.com', name: 'Noa Reyes', password: 'six woollen maps unfolded' } as const;
/** Stands in the picture beside its pixels, as the place does where a photo was taken. */
export const IN_THE_PICTURE = 'taken at 52.5163 13.3777';
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><script>top.hacked = 1; globalThis.hacked = 1;</script><rect width="50" height="50" fill="red" onload="globalThis.hacked = 1"/></svg>`;

/** A picture of one colour. Without a colour it is black with one bit for each pixel, so that a small file can have very many of them. */
function png(width: number, height: number, color?: readonly [number, number, number]): Buffer {
  const part = (kind: string, data: Buffer): Buffer => {
    const body = Buffer.concat([Buffer.from(kind, 'latin1'), data]);
    const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    length.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set(color ? [8, 2] : [1, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), color ? Buffer.alloc(width * 3, Buffer.from(color)) : Buffer.alloc(Math.ceil(width / 8))]);
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), part('IHDR', head), part('tEXt', Buffer.from(`Comment\0${IN_THE_PICTURE}`, 'latin1')), part('IDAT', deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))), part('IEND', Buffer.alloc(0))]);
}
/** One page, green all over. */
function pdf(): Buffer {
  const drawing = '0 0.6 0 rg 0 0 300 400 re f';
  const parts = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Contents 4 0 R /Resources << >> >>', `<< /Length ${drawing.length} >>\nstream\n${drawing}\nendstream`];
  let text = '%PDF-1.4\n';
  const starts = parts.map((part, index) => { const at = text.length; text += `${index + 1} 0 obj\n${part}\nendobj\n`; return at; });
  const table = starts.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('');
  return Buffer.from(`${text}xref\n0 5\n0000000000 65535 f \n${table}trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${text.length}\n%%EOF\n`, 'latin1');
}

type Named = Record<string, unknown>;
interface StoredFile { id: string; filename: string }
const option = (name: string, color: string, index: number): object => ({ id: `sel${name.replace(/\W/g, '').padEnd(13, 'x').slice(0, 13)}${index}`, name, color });
const options = (...all: [string, string][]): object => ({ options: all.map(([name, color], index) => option(name, color, index)) });
/** All files of the example, as they are in the kit. */
export const EXAMPLE = ['extension.json', 'App.tsx', 'Projects.tsx', 'Reviews.tsx', 'Wishes.tsx', 'parts.tsx', 'styles.css'].map((path) => ({ path, text: readProject(`packages/extension-kit/examples/client-dashboard/${path}`) }));

/** As the guide says it: a base for an agency, a group with rules for each client, and an interface whose page is the example. */
export async function addClientWork(site: Site) {
  const { ada, workspaceId } = site;
  const { id: baseId } = await ada.send('POST', `/workspaces/${workspaceId}/bases`, { name: 'Client work', timeZone: 'Europe/Berlin' });
  const inBase = `/bases/${baseId}`;
  const field = (name: string, type: string, settings: object = {}): object => ({ name, type, options: settings });
  const table = (name: string, ...fields: object[]): Promise<CreatedTable> => ada.send<CreatedTable>('POST', `${inBase}/tables`, { name, fields });
  const clients = await table('Clients', field('Name', 'text'), field('Private note', 'text'));
  const link = field('Client', 'link', { tableId: clients.id, single: true });
  const projects = await table('Projects', field('Name', 'text'), link, field('Progress', 'percent', { precision: 0 }), field('State', 'singleSelect', options(['Running', 'yellow'], ['Done', 'green'])), field('Due', 'date', { format: 'iso' }), field('News', 'longText'), field('Files', 'attachment'), field('Margin', 'text'));
  const reviews = await table('To approve', field('Title', 'text'), link, field('Files', 'attachment'), field('Decision', 'singleSelect', options(['Approved', 'green'], ['Changes wanted', 'orange'])), field('Comment', 'longText'));
  const wishes = await table('Wishes', field('Title', 'text'), link, field('Details', 'longText'), field('State', 'singleSelect', options(['Planned', 'blue'])));
  const described = await ada.send<BaseDescription>('GET', inBase);
  const at = (tableId: string) => (name: string): string => described.tables.find(({ id }) => id === tableId)?.fields.find((one) => one.name === name)?.id ?? '';
  const [ofClient, ofProject, ofReview, ofWish] = [at(clients.id), at(projects.id), at(reviews.id), at(wishes.id)];
  const add = async (tableId: string, fields: Named): Promise<string> => {
    const { records: [made] } = await ada.send<{ records: { id: string }[] }>('POST', `${inBase}/tables/${tableId}/records`, { records: [{ fields: Object.fromEntries(Object.entries(fields).map(([name, value]) => [at(tableId)(name), value])) }], convertText: true });
    return made?.id ?? '';
  };
  const attach = async (tableId: string, record: string, name: string, bytes: Buffer): Promise<StoredFile> => {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(bytes)]), name);
    return ada.send<StoredFile>('POST', `${inBase}/tables/${tableId}/records/${record}/fields/${at(tableId)('Files')}/attachments`, form);
  };
  const read = async (tableId: string): Promise<{ id: string; fields: Named }[]> => (await ada.send<{ records: { id: string; fields: Named }[] }>('POST', `${inBase}/tables/${tableId}/records/query`, {})).records;

  const harbour = await add(clients.id, { Name: 'Harbour & Co', 'Private note': 'Pays late' });
  const lantern = await add(clients.id, { Name: 'Lantern Works', 'Private note': 'Friendly' });
  const signs = await add(projects.id, { Name: 'Signs for the pier', Client: [harbour], Progress: 0.4, State: 'Running', Due: '2027-03-12', News: 'The first drafts are here.', Margin: 'Secret margin' });
  const lamps = await add(projects.id, { Name: 'Lamp catalogue', Client: [lantern], Progress: 0.75, State: 'Running', Margin: 'Secret margin' });
  const poster = await add(reviews.id, { Title: 'Poster for summer', Client: [harbour] });
  const letter = await add(reviews.id, { Title: 'Letterhead', Client: [harbour] });
  const cover = await add(reviews.id, { Title: 'Cover of the catalogue', Client: [lantern] });
  const bytes = { red: png(1600, 800, [200, 0, 0]), blue: png(300, 300, [0, 0, 200]), pdf: pdf(), svg: Buffer.from(SVG) };
  const files = {
    pier: await attach(projects.id, signs, 'pier.png', bytes.red), offer: await attach(projects.id, signs, 'offer.pdf', bytes.pdf), logo: await attach(projects.id, signs, 'logo.svg', bytes.svg), huge: await attach(projects.id, signs, 'huge.png', png(20_000, 20_000)),
    lamp: await attach(projects.id, lamps, 'lamp.png', bytes.blue), notes: await attach(reviews.id, letter, 'notes.txt', Buffer.from('Two lines\nof text')),
    website: await attach(reviews.id, letter, 'website.txt', Buffer.from('Hello <script>top.hacked = 1; globalThis.hacked = 1</script>')), broken: await attach(reviews.id, letter, 'broken.png', bytes.red.subarray(0, 40)), brokenPage: await attach(reviews.id, letter, 'broken.pdf', Buffer.from('%PDF-1.4 and nothing more')),
    poster: await attach(reviews.id, poster, 'poster.png', bytes.red), cover: await attach(reviews.id, cover, 'cover.png', bytes.blue),
  };

  // Nobody sees a record by itself. Ada is not limited, because she manages the rights.
  /** What everyone may see, the groups of the clients see whole, too. Whoever sets that says so. */
  const rule = (principal: object, tableId: string, records: unknown): Promise<unknown> => ada.send('PUT', `${inBase}/record-rules`, { principal, tableId, records, open: records === 'all' ? [tableId] : [] });
  for (const { id } of [clients, projects, reviews, wishes]) await rule({ type: 'everyone' }, id, 'none');
  const { id: interfaceId } = await ada.send('POST', `${inBase}/interfaces`, { name: 'Your projects with us', description: '' });
  for (const [person, client, name] of [[MIA, harbour, 'Harbour & Co'], [NOA, lantern, 'Lantern Works']] as const) {
    const guest = new Client(site.url);
    const { secret } = await ada.send<NewLink>('POST', '/users/invites', { email: person.email });
    await guest.send('POST', '/invites/accept', { secret, name: person.name, password: person.password });
    const { user } = await guest.send<{ user: { id: string } }>('GET', '/session');
    const group = { type: 'group', id: (await ada.send('POST', '/groups', { name: `Client: ${name}` })).id };
    await ada.send('PATCH', `/groups/${group.id}`, { add: [user.id] });
    await ada.send('PUT', `${inBase}/access`, { principal: group, scope: { level: 'interface', id: interfaceId }, role: 'editor' });
    await rule(group, clients.id, { match: 'all', items: [{ fieldId: ofClient('Name'), operator: 'is', value: name }] });
    for (const [tableId, of] of [[projects.id, ofProject], [reviews.id, ofReview], [wishes.id, ofWish]] as const) await rule(group, tableId, { match: 'all', items: [{ fieldId: of('Client'), operator: 'hasAnyOf', value: [client] }] });
  }

  const source = (key: string, tableId: string, chosen: Record<string, string>, editable: string[] = [], allowCreate = false) => {
    const linkChoices = { match: 'all', items: [{ fieldId: ofClient('Name'), operator: 'isNotEmpty' }] };
    return {
      key, fields: Object.fromEntries(Object.entries(chosen).map(([handle, name]) => [handle, [at(tableId)(name)]])),
      source: {
        tableId, filter: null, sort: [], allowCreate, allowDelete: false, allowComments: false, detailPageId: null,
        fields: Object.values(chosen).map((name) => ({ fieldId: at(tableId)(name), shown: true, editable: editable.includes(name), ...(name === 'Client' && editable.includes(name) ? { linkChoices } : {}) })),
      },
    };
  };
  const sources = [
    source('clients', clients.id, { name: 'Name' }), source('projects', projects.id, { name: 'Name', client: 'Client', progress: 'Progress', state: 'State', due: 'Due', news: 'News', files: 'Files' }),
    source('reviews', reviews.id, { title: 'Title', client: 'Client', files: 'Files', decision: 'Decision', comment: 'Comment' }, ['Decision', 'Comment']),
    source('wishes', wishes.id, { title: 'Title', client: 'Client', details: 'Details', state: 'State' }, ['Title', 'Client', 'Details'], true),
  ];
  /** Holds the whole page to one client, whoever looks at it. */
  const onlyFor = (client: { id: string; name: string }) => sources.map((one) => {
    const filter = one.key === 'clients' ? { fieldId: ofClient('Name'), operator: 'is', value: client.name } : { fieldId: at(one.source.tableId)('Client'), operator: 'hasAnyOf', value: [client.id] };
    return { ...one, source: { ...one.source, filter: { match: 'all', items: [filter] } } };
  });
  /** Publishes an extension and a page with it, whose tables are those of the example. */
  const page = async (name: string, own: { path: string; text: string }[], only?: { id: string; name: string }): Promise<string> => {
    const made = await ada.send<{ id: string; revision: string }>('POST', `/workspaces/${workspaceId}/extensions/file`, { format: 'sharetable-extension', version: 1, name, description: '', files: own });
    await ada.send('POST', `/workspaces/${workspaceId}/extensions/${made.id}/publish`, { ifRevision: made.revision });
    const inside = `${inBase}/interfaces/${interfaceId}/pages`;
    const draft = await ada.send<{ id: string; revision: string }>('POST', inside, { name, draft: { type: 'extension', description: '', extensionId: made.id, version: 1, settings: {}, sources: only ? onlyFor(only) : sources } });
    // Without the rules of the guide the clients see everything there. Where a flow does that, it is meant.
    const { open } = await ada.send<{ open: { tableId: string }[] }>('POST', `${inside}/${draft.id}/publish/plan`, { ifRevision: draft.revision });
    await ada.send('POST', `${inside}/${draft.id}/publish`, { ifRevision: draft.revision, open: open.map(({ tableId }) => tableId) });
    return draft.id;
  };
  return { baseId, interfaceId, page, rule, dashboard: await page('Dashboard', EXAMPLE), tables: { clients, projects, reviews, wishes }, records: { harbour, lantern, signs, lamps, poster, letter, cover }, files, bytes, read, at, add };
}
