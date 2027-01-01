import assert from 'node:assert/strict';
import type { FrameLocator, Page } from 'playwright-core';
import { Client } from '../client.ts';
import { addDemoInterface } from '../interfaceData.ts';
import { until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';
import { group, isSaved, publish } from './interfaceBuild.ts';

/** An extension as an AI writes it: a sentence before each file, and one block that says nothing about where it belongs. */
const manifest = (more: object = {}, may: readonly string[] = ['update']): string => JSON.stringify({
  name: 'Finishing line', description: 'Projects that are nearly done.',
  needs: { tables: [{ key: 'jobs', label: 'Jobs', fields: [{ key: 'title', label: 'Title', types: ['text'] }, { key: 'ready', label: 'Ready', types: ['checkbox'] }], may, ...more }], settings: [{ key: 'greeting', label: 'Greeting', type: 'text', default: 'Hello' }] },
}, null, 2);
const APP = `import { useState } from 'react';
import { Button, useRecords, useSettings, useUpdate } from '@toastable/extension';
import { Heading } from './Heading';

export default function App() {
  const { greeting } = useSettings<{ greeting: string }>();
  const { records } = useRecords('jobs', { sort: 'title' });
  const update = useUpdate('jobs');
  const [problem, setProblem] = useState('');
  return (
    <main className="grid gap-3 p-4">
      <Heading>{greeting}, {records.length} jobs</Heading>
      <p role="alert">{problem}</p>
      <ul>{records.map((job) => (
        <li key={job.id} className="flex items-center gap-2">{String(job.fields.title)}
          {job.fields.ready ? <b>Ready</b> : <Button onClick={() => { update(job.id, { ready: true }).catch((error: Error) => { setProblem(error.message); }); }}>Finish {String(job.fields.title)}</Button>}</li>
      ))}</ul>
    </main>
  );
}`;
const HEADING = 'export const Heading = ({ children }: { children: React.ReactNode }) => <h2 className="text-3xl font-bold text-red-700">{children}</h2>;';
const ANSWER = `Here you are.\n\n**extension.json**\n\n\`\`\`json\n${manifest()}\n\`\`\`\n\n### \`App.tsx\`\n\n\`\`\`tsx\n${APP}\n\`\`\`\n\n\`\`\`tsx\n// Heading.tsx\n${HEADING}\n\`\`\`\n\nInstall it like this:\n\n\`\`\`sh\nnpm run build\n\`\`\`\n`;

const code = (page: Page) => page.getByRole('textbox', { name: /^Code of / });
/** Everything in the editor, new. Deleted first: if the browser itself replaces several lines, it adds a style that the policy of the page refuses. */
async function rewrite(page: Page, text: string): Promise<void> { for (const key of ['ControlOrMeta+a', 'Delete']) await page.keyboard.press(key); await page.keyboard.insertText(text); }
const inPreview = (page: Page): FrameLocator => page.getByRole('region', { name: 'Preview' }).frameLocator('iframe');
const publishVersion = async (page: Page, note: string): Promise<string> => {
  await until(() => page.getByRole('region', { name: 'Console' }).getByRole('status').innerText(), (now) => now === 'No problems found.', 'The code is right');
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('heading', { name: /^What it asks for/ }).waitFor();
  const said = await dialog.innerText();
  await dialog.getByLabel('What is new?').fill(note);
  await dialog.getByRole('button', { name: 'Publish', exact: true }).click();
  await dialog.waitFor({ state: 'detached' });
  return said;
};

/** Written with a mistake, then right, then by an AI. */
async function write(stage: Stage, page: Page): Promise<string> {
  await page.getByRole('button', { name: 'More about Studio North' }).click();
  await page.getByRole('menuitem', { name: 'Extensions' }).click();
  await page.getByRole('button', { name: 'New extension' }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('Finishing line');
  await page.keyboard.press('Enter');
  await inPreview(page).getByText('Hello from your extension').waitFor();
  const at = new URL(page.url()).pathname;

  // A mistake is said with its line, what worked before goes on, and a click leads there.
  await code(page).click();
  await rewrite(page, 'export default function App( {\n  return <h2 className="text-3xl">Hello again</h2>;\n}\n');
  const said = page.getByRole('region', { name: 'Console' });
  await said.getByRole('button', { name: /^App\.tsx, line 2/ }).click();
  await inPreview(page).getByText('Hello from your extension').waitFor();
  assert(await page.getByRole('button', { name: 'Publish', exact: true }).isDisabled(), 'Nothing with a mistake is published');
  await until(() => page.evaluate('document.activeElement?.shadowRoot?.activeElement?.role ?? null'), (now) => now === 'textbox', 'The code has the focus');
  await rewrite(page, 'import { use');
  await page.keyboard.type('Rec');
  await page.getByRole('option', { name: /^useRecords/ }).first().waitFor();
  await page.keyboard.press('Escape');
  await rewrite(page, 'export default function App() {\n  return <h2 className="text-3xl">Hello again</h2>;\n}\n');
  const heading = inPreview(page).getByRole('heading', { name: 'Hello again' });
  await heading.waitFor();
  const size = await heading.evaluate((element) => (globalThis as unknown as { getComputedStyle(of: unknown): { fontSize: string } }).getComputedStyle(element).fontSize);
  assert.equal(size, '30px', 'Classes of Tailwind work');

  // What an AI gets, and what it gives back.
  await page.getByRole('button', { name: 'Ask an AI' }).click();
  await page.getByRole('dialog').getByRole('textbox').fill('Show what is nearly done');
  await page.getByRole('button', { name: 'Copy everything' }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  const copied = await page.evaluate('navigator.clipboard.readText()') as string;
  for (const part of ['Show what is nearly done', 'Hello again', 'useRecords', 'extension.json']) assert(copied.includes(part), `"${part}" is copied`);
  assert.deepEqual((await stage.records()).filter(({ fields }) => copied.includes(String(fields[stage.fieldId('Title')]))), [], 'No record is copied');
  await page.getByRole('button', { name: 'Put in its answer' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('The whole answer').fill(ANSWER);
  assert.match(await dialog.innerText(), /New: Heading\.tsx\s+Changed: extension\.json, App\.tsx[^]*One block of code is left out/);
  await dialog.getByRole('button', { name: 'Put into the draft' }).click();
  await page.getByRole('list', { name: 'Files' }).getByRole('button', { name: 'Heading.tsx', exact: true }).waitFor();
  return at;
}

export const extensionWrite: Flow = {
  name: 'an extension is written, corrected, given to an AI and back, tried, published, put on a page and into a base, and somebody else changes a record with it', records: 6,
  async run(stage) {
    const { site } = stage;
    const { ada, baseId, workspaceId } = site;
    const { interfaceId } = await addDemoInterface(ada, new Client(site.url), site);
    const page = await stage.signIn('ada', '/', { width: 1500, height: 950 });
    const at = await write(stage, page);
    const ready = async (): Promise<number> => (await stage.records()).filter(({ fields }) => fields[stage.fieldId('Approved')] === true).length;
    const before = await ready();

    // In the preview with a table that the author picks. It only reads until that is switched on.
    const tables = page.getByRole('region', { name: 'Tables of the preview' });
    if (!await tables.isVisible()) await page.getByRole('button', { name: 'Tables', exact: true }).click();
    await tables.getByRole('combobox', { name: 'Table for Jobs' }).selectOption({ label: 'Projects' });
    await tables.getByRole('combobox', { name: 'Ready' }).selectOption({ label: 'Approved' });
    await page.getByRole('button', { name: 'Tables', exact: true }).click();
    await inPreview(page).getByRole('heading', { name: 'Hello, 6 jobs' }).waitFor();
    // Closing the tables can start the preview anew, and a click just before that is lost with it.
    const refusal = inPreview(page).getByText('This place does not let the extension update records');
    await until(async () => {
      if (!await refusal.isVisible()) await inPreview(page).getByRole('button', { name: /^Finish/ }).first().click();
      return refusal.waitFor({ timeout: 3000 }).then(() => true, () => false);
    }, (isThere) => isThere, 'The preview says that it may not write');
    assert.equal(await ready(), before, 'The preview changes nothing by itself');
    await page.getByRole('combobox', { name: 'Colours of the preview' }).selectOption('dark');
    await until(() => inPreview(page).locator('html').evaluate((element) => (element as unknown as { className: string }).className), (now) => now.includes('dark'), 'The preview is dark');

    const first = await publishVersion(page, 'The first one');
    assert.match(first, /It needs a table for “Jobs”[^]*It would like to change records of “Jobs”/);
    await page.getByText('Version 1', { exact: true }).waitFor();

    // On a page. What it may change is a decision of whoever builds the page.
    await page.goto(`${site.url}/i/${baseId}/${interfaceId}`);
    await page.getByRole('button', { name: 'New page' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('radio', { name: /^An extension/ }).check({ force: true });
    await dialog.getByRole('combobox', { name: 'Extension' }).selectOption({ label: 'Finishing line' });
    await dialog.getByRole('button', { name: 'Create' }).click();
    await page.getByText('Not published', { exact: true }).waitFor();
    const needs = await group(page, 'Tables and fields');
    await needs.getByRole('combobox', { name: 'Table for Jobs' }).selectOption({ label: 'Projects' });
    await needs.getByRole('combobox', { name: 'Ready' }).selectOption({ label: 'Approved' });
    await needs.getByRole('checkbox', { name: 'Change “Approved”' }).check();
    await isSaved(page);
    await page.frameLocator('iframe').getByRole('heading', { name: 'Hello, 6 jobs' }).waitFor();
    await publish(page);
    const shown = new URL(page.url()).pathname;

    // Cem can open nothing but this interface.
    const cem = await stage.signIn('cem', shown);
    const inside = cem.frameLocator('iframe');
    const button = inside.getByRole('button', { name: /^Finish/ }).first();
    const title = (await button.innerText()).replace(/^Finish /, '');
    await button.click();
    await inside.getByRole('listitem').filter({ hasText: title }).getByText('Ready').waitFor();
    assert.equal(await until(ready, (now) => now !== before, 'The record is changed'), before + 1);
    await cem.getByRole('button', { name: /^Undo/ }).click();
    await until(ready, (now) => now === before, 'It is taken back');

    // Another version asks for more. The page stays with the one it has until somebody looks at that.
    await page.goto(`${site.url}${at}`);
    await page.getByRole('list', { name: 'Files' }).getByRole('button', { name: 'extension.json', exact: true }).click();
    await until(() => code(page).getAttribute('aria-label'), (now) => now?.startsWith('Code of extension.json') === true, 'The other file is open');
    await code(page).click();
    await rewrite(page, manifest({}, ['update', 'delete']));
    await until(() => page.locator('[data-saving]').innerText(), (now) => now === 'Saved', 'It is saved');
    assert.match(await publishVersion(page, 'Deletes what is over'), /in addition[^]*delete[^]*Changed: extension\.json/i);
    await page.goto(`${site.url}${shown}?build=1`);
    const which = await group(page, 'Extension');
    await which.getByText('Deletes what is over').waitFor();
    await which.getByRole('button', { name: 'Take version 2' }).click();
    await (await group(page, 'Tables and fields')).getByRole('checkbox', { name: 'Delete records' }).waitFor();
    assert.equal(await (await group(page, 'Tables and fields')).getByRole('checkbox', { name: 'Delete records' }).isChecked(), false, 'Taking a version gives it nothing more');

    // Beside the tables of a base, where Ben finds it.
    await page.goto(`${site.url}${stage.projects}`);
    await page.getByRole('button', { name: 'Add an extension' }).click();
    await page.getByRole('dialog').getByRole('combobox', { name: 'Extension' }).selectOption({ label: 'Finishing line' });
    await page.getByRole('dialog').getByRole('button', { name: 'Next' }).click();
    await page.getByRole('dialog').getByRole('combobox', { name: 'Table for Jobs' }).selectOption({ label: 'Projects' });
    await page.getByRole('dialog').getByRole('combobox', { name: 'Ready' }).selectOption({ label: 'Approved' });
    await page.getByRole('dialog').getByRole('checkbox', { name: 'Change “Approved”' }).check();
    await page.getByRole('dialog').getByRole('button', { name: 'Add' }).click();
    await page.frameLocator('iframe').getByRole('heading', { name: 'Hello, 6 jobs' }).waitFor();
    const ben = await stage.signIn('ben', new URL(page.url()).pathname);
    await ben.frameLocator('iframe').getByRole('button', { name: /^Finish/ }).first().waitFor();
    // A frame shows its buttons a moment before clicks reach it.
    await ben.waitForTimeout(500);
    await ben.frameLocator('iframe').getByRole('button', { name: /^Finish/ }).first().click();
    await until(ready, (now) => now === before + 1, 'Ben has changed one');
    assert.equal(await ben.getByRole('button', { name: 'Add an extension' }).count(), 0);

    // Ben writes none, so he sees what there is and not the code.
    await ben.goto(`${site.url}/extensions/${workspaceId}`);
    await ben.getByText('You don\'t build pages or tables in this workspace').waitFor();
  },
};
