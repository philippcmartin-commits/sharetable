import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { newId, parcelSchema } from '@sharetable/shared';
import type { ArrivalReport, Id, LeftOut, Parcel } from '@sharetable/shared';
import { folderSource } from '../data/moving/parcel/folder.ts';
import { readJson } from '../data/moving/parcel/json.ts';
import { BrokenParcel } from '../data/moving/parcel/source.ts';
import { openParcel, unzipParcel } from '../moving/zip/parcel.ts';
import { start } from './start.ts';

/** More of the same help nobody. */
const SHOWN = 100;
interface ParcelCheck { /** Nothing is wrong, and nothing gets lost that the parcel doesn't say itself. */ isGood: boolean; lines: string[] }

/** Tries a parcel out: a folder or a ZIP file becomes a base in a new, empty ShareTable that is thrown away afterwards. So these are the checks that count. */
export async function checkParcel(path: string): Promise<ParcelCheck> {
  const own = await mkdtemp(join(tmpdir(), 'sharetable-check-'));
  try {
    const folder = (await stat(path)).isFile() ? await unpacked(resolve(path), join(own, 'parcel')) : resolve(path);
    const text = await folderSource(folder).describe();
    const json = readJson(text);
    if (!json) return bad('parcel.json is not valid JSON.', [whereBroken(text)]);
    const checked = parcelSchema.safeParse(json.value);
    if (!checked.success) return bad(`parcel.json does not follow the format in ${checked.error.issues.length} places:`, checked.error.issues.map(({ path: at, message }) => `${at.map(String).join('.') || 'the whole file'}: ${message}`));
    const strays = await straysIn(folder, checked.data);
    const { problem, report, details } = await tryOut(folder, join(own, 'data'));
    if (!report) return bad(`It could not become a base (${problem}).`, details);
    return judged(checked.data, report, strays);
  } catch (error) {
    if (error instanceof BrokenParcel) return bad(`${error.message}.`, []);
    throw error;
  } finally { await rm(own, { recursive: true, force: true, maxRetries: 5 }); }
}

const listed = (lines: readonly string[]): string[] => [...lines.slice(0, SHOWN).map((line) => `- ${line}`), ...(lines.length > SHOWN ? [`- and ${lines.length - SHOWN} more`] : [])];
const bad = (first: string, details: readonly string[]): ParcelCheck => ({ isGood: false, lines: [`WRONG: ${first}`, ...listed(details)] });

async function unpacked(zip: string, folder: string): Promise<string> {
  await unzipParcel(await openParcel(zip), folder, () => undefined);
  return folder;
}
function whereBroken(text: string): string {
  try { JSON.parse(text); return 'It is nested too deep'; } catch (error) { return (error as Error).message; }
}
/** Files that nothing asks for. Mostly a typing mistake in an ID, and then all records of that table would be missing without a word. */
async function straysIn(folder: string, { tables }: Parcel): Promise<string[]> {
  const known = new Set(tables.map(({ id }) => `${id}.jsonl`));
  const there = await readdir(join(folder, 'records')).catch(() => [] as string[]);
  return [
    ...there.filter((name) => !known.has(name)).map((name) => `records/${name}: no table in parcel.json has this ID`),
    ...tables.filter(({ id, records }) => records > 0 && !there.includes(`${id}.jsonl`)).map(({ id, name }) => `records/${id}.jsonl is missing, for the table “${name}”`),
  ];
}

async function tryOut(folder: string, data: string): Promise<{ problem: string | null; report: ArrivalReport | null; details: string[] }> {
  // The key lies open: there is no secret in this one, and it lives for seconds.
  const running = await start({ data, port: 0, key: { protection: null } });
  try {
    const { moving, accounts } = running.parts;
    const send = sender(running.url);
    await send('/setup', { code: running.setupCode, email: 'check@example.com', name: 'Check', password: newId('session') + newId('session') });
    const { id: workspaceId } = await send('/workspaces', { name: 'Check' }) as { id: Id<'workspace'> };
    const userId = accounts.data.users.list()[0]!.id;
    const { id, done } = moving.unpack({ from: folder, workspaceId, userId, name: null, people: { match: 'names' }, need: () => undefined });
    const problem = await done;
    if (problem === null) return { problem, report: moving.report(moving.read(userId, id).baseId!), details: [] };
    const log = await readFile(join(data, 'logs', 'server.log'), 'utf8').catch(() => '');
    return { problem, report: null, details: problem === 'serverError' ? [`This is a mistake of ShareTable, please report it. ${log.trim().split('\n').at(-1) ?? ''}`] : [] };
  } finally { await running.stop(); }
}
function sender(url: string): (path: string, body: object) => Promise<unknown> {
  let [cookie, csrf] = ['', ''];
  return async (path, body) => {
    const answer = await fetch(`${url}/api/v1${path}`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', origin: url, cookie, 'x-csrf-token': csrf } });
    if (!answer.ok) throw new Error(`The new ShareTable for this check did not work: ${path} ${answer.status}`);
    cookie = answer.headers.getSetCookie().map((line) => line.split(';')[0]).join('; ') || cookie;
    const read = await answer.json() as { csrfToken?: string };
    csrf = read.csrfToken ?? csrf;
    return read;
  };
}

function judged(parcel: Parcel, { counts, compared, left, more, secrets }: ArrivalReport, strays: readonly string[]): ParcelCheck {
  const keyOf = ({ where, what, how, why }: LeftOut): string => JSON.stringify([where, what, how, why]);
  const declared = new Set(parcel.left.map(keyOf));
  // Nobody has an account here, so nobody could be found.
  const found = left.filter((one) => !declared.has(keyOf(one)) && one.what !== 'person');
  const differ = compared.filter(({ different }) => different > 0);
  const lines = [
    ...found.map(({ where, what, how, why, count, original }) => `${where} (${what}, ${how}${count > 1 ? `, ${count} times` : ''}): ${why}${original === undefined ? '' : `. It was: ${original.slice(0, 200)}`}`),
    ...(more > 0 ? [`${more} more kinds of things`] : []),
    ...differ.map(({ where, records, different, examples: [first] }) => `${where}: ${different} of ${records} results are others here than in “shown”${first ? `, for example “${first.there}” there and “${first.here}” here` : ''}`),
  ];
  const isGood = strays.length === 0 && lines.length === 0;
  return {
    isGood,
    lines: [
      isGood ? 'GOOD: everything in this parcel becomes part of the base.' : 'NOT ALL OF IT: it becomes a base, but look at these:',
      ...listed([...strays, ...lines]),
      '', 'What arrived, of what the parcel has:', ...counts.filter(({ there }) => there > 0).map(({ what, there, here }) => `- ${what}: ${here} of ${there}`),
      ...(declared.size > 0 ? ['', `The parcel itself says about ${declared.size} things that they are missing or changed. People see that list.`] : []),
      ...(secrets.length > 0 ? ['', `Scripts ask for these secrets, which people have to enter: ${secrets.join(', ')}`] : []),
    ],
  };
}
