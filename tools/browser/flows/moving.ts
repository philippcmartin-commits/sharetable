import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import type { BaseDescription, WorkspaceSummary } from '../../../packages/shared/src/index.ts';
import { until } from '../stage.ts';
import type { Stage } from '../stage.ts';

/** What the flows for moving a base in have in common. */
export async function toChoices(page: Page): Promise<void> {
  await page.getByRole('link', { name: 'Move a base here' }).click();
  await page.getByRole('heading', { name: 'Move a base here', level: 1 }).waitFor();
}
/** Everything that a page asks of anybody but our own server. */
export function strangersOf(stage: Stage, page: Page): string[] {
  const foreign: string[] = [];
  page.on('request', (request) => { if (!request.url().startsWith(stage.site.url) && !/^(data|blob):/.test(request.url())) foreign.push(request.url()); });
  return foreign;
}
/** Everything that stays in the browser or can be seen there, to look for a secret in it. */
async function keptIn(page: Page): Promise<string> {
  return page.evaluate(`JSON.stringify([{ ...localStorage }, { ...sessionStorage }, location.href, document.title, document.cookie, history.state, document.documentElement.outerHTML,
    [...document.querySelectorAll('input')].map((input) => input.value), performance.getEntriesByType('resource').map(({ name }) => name)])`);
}
export async function assertForgotten(page: Page, ...secrets: string[]): Promise<void> {
  const all = await keptIn(page);
  for (const secret of secrets) assert.equal(all.includes(secret), false, 'A token or a password is still somewhere');
}
/** Waits for the end, opens the report and gives the new base. */
export async function arrived(stage: Stage, page: Page, name: string): Promise<BaseDescription> {
  const card = page.getByRole('group', { name: `Import of "${name}"` });
  await card.getByText('Ready.').waitFor();
  await card.getByRole('link', { name: 'What came along' }).click();
  await page.getByRole('heading', { name: 'Counted on both sides' }).waitFor();
  return baseCalled(stage, name);
}
async function baseCalled({ site: { ada } }: Stage, name: string): Promise<BaseDescription> {
  const found = await until(async () => (await ada.send<{ workspaces: WorkspaceSummary[] }>('GET', '/workspaces')).workspaces.flatMap(({ bases }) => bases).find((base) => base.name === name), (one) => one !== undefined, `There is a base "${name}"`);
  return ada.send<BaseDescription>('GET', `/bases/${found?.id}`);
}
type Row = { id: string; fields: Record<string, unknown> };
/** The records of a table, with the names of the fields instead of their IDs. */
export async function rowsOf({ site: { ada } }: Stage, base: BaseDescription, table: string): Promise<Row[]> {
  const found = base.tables.find(({ name }) => name === table);
  assert(found, `There is no table ${table}`);
  const { records } = await ada.send<{ records: Row[] }>('POST', `/bases/${base.id}/tables/${found.id}/records/query`, {});
  return records.map(({ id, fields }) => ({ id, fields: Object.fromEntries(found.fields.map((field) => [field.name, fields[field.id]])) }));
}
