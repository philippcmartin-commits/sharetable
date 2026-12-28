import assert from 'node:assert/strict';
import type { Locator, Page } from 'playwright-core';
import type { BaseDescription, SyncView, TableDescription } from '../../packages/shared/src/index.ts';
import type { Stage } from './stage.ts';
import { until } from './stage.ts';

/** A second base beside the demo, in which Ben has this role. */
export async function addShowroom({ site }: Stage, role: 'editor' | 'owner'): Promise<string> {
  const { id } = await site.ada.send('POST', `/workspaces/${site.workspaceId}/bases`, { name: 'Showroom', timeZone: 'Europe/Berlin' });
  await site.ada.send('PUT', `/bases/${id}/access`, { principal: { type: 'user', id: site.benId }, scope: { level: 'base', id }, role });
  return id;
}
export async function tableIn({ site }: Stage, baseId: string, name: string): Promise<TableDescription> {
  const table = (await site.ada.send<BaseDescription>('GET', `/bases/${baseId}`)).tables.find((one) => one.name === name);
  assert(table, `There is no table "${name}"`);
  return table;
}
export const syncsIn = async ({ site }: Stage, baseId: string): Promise<SyncView[]> => (await site.ada.send<{ syncs: SyncView[] }>('GET', `/bases/${baseId}/syncs`)).syncs;
export const columnOf = (table: TableDescription, name: string): string => {
  const field = table.fields.find((one) => one.name === name);
  assert(field, `There is no field "${name}" in ${table.name}`);
  return field.id;
};
/** What a field says in every record, in the order of the table. */
export async function valuesOf({ site }: Stage, baseId: string, table: TableDescription, name: string): Promise<unknown[]> {
  const { records } = await site.ada.send<{ records: { fields: Record<string, unknown> }[] }>('POST', `/bases/${baseId}/tables/${table.id}/records/query`, {});
  return records.map(({ fields }) => fields[columnOf(table, name)] ?? null);
}
/** The first step, for the projects of the demo. */
export async function beginSync(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'New table' }).click();
  await page.getByRole('menuitem', { name: 'Sync from another base' }).click();
  const dialog = page.getByRole('dialog', { name: 'Sync from another base' });
  await dialog.getByLabel('Base').selectOption({ label: 'Productions' });
  await dialog.getByLabel('Table', { exact: true }).selectOption({ label: 'Projects' });
  await dialog.getByLabel('Name of the table here').waitFor();
  return dialog;
}
export async function next(dialog: Locator, heading: string): Promise<void> {
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByRole('heading', { name: heading }).waitFor();
}
/** Signing in counts as entering the password for a while, so it is not always asked. */
export async function passwordIfAsked(page: Page, password: string, done: Locator): Promise<void> {
  const question = page.getByRole('dialog', { name: 'Enter your password again' });
  await until(async () => await question.count() + await done.count(), (now) => now > 0, 'Neither the question for the password nor what comes after it');
  if (await question.count() === 0) return;
  await question.getByLabel('Password').fill(password);
  await question.getByRole('button', { name: 'Continue' }).click();
}
