import assert from 'node:assert/strict';
import { PEOPLE } from '../demoData.ts';
import type { Flow } from '../stage.ts';

type Answer = { records?: { id: string }[]; ids?: string[]; id?: string; error?: unknown };
/** The examples are there to be copied, so they are run exactly as they stand on the page. Only the token and the ID of a record are put in, as the page says. */
export const api: Flow = {
  name: 'the examples on the API page work when they are copied, and the OpenAPI file can be downloaded', records: 12,
  async run(stage) {
    const { ada: owner, baseId } = stage.site;
    await owner.send('POST', '/session/confirm', { password: PEOPLE[0].password });
    const { secret } = await owner.send<{ secret: string }>('POST', '/me/tokens', { name: 'Flow', baseIds: [baseId], canWrite: true, expiresAt: new Date(Date.now() + 3_600_000).toISOString() });
    const page = await stage.signIn('ada', `/${baseId}/api`);
    await page.getByRole('combobox', { name: 'Table' }).selectOption(stage.site.tables.projects.id);
    await page.getByRole('button', { name: 'JavaScript' }).click();
    // All windows of the browser have one clipboard, and other flows use it at the same time.
    await page.evaluate('navigator.clipboard.writeText = async (text) => { window.copied = text; }');
    let recordId = (await stage.records())[0]?.id ?? '';
    const run = async (title: string): Promise<Answer> => {
      await page.getByRole('region', { name: title }).getByRole('button', { name: 'Copy' }).click();
      const code = (await page.evaluate('window.copied') as string).replace('YOUR_TOKEN', secret).replaceAll('rec0123456789abcd', recordId);
      const answer = await (new Function(`return (async () => { ${code} return data; })()`) as () => Promise<Answer>)();
      assert.equal(answer.error, undefined, `${title}: ${JSON.stringify(answer.error)}`);
      return answer;
    };
    assert.equal((await run('Read one record')).id, recordId);
    recordId = (await run('Create records')).records?.[0]?.id ?? '';
    assert.equal((await run('List records with a filter')).records?.[0]?.id, recordId, 'The new record is not found by the filter');
    assert.equal((await run('Update records')).records?.[0]?.id, recordId);
    assert.equal((await run('Update a record, or create it if there is none')).records?.[0]?.id, recordId, 'A second record was made');
    assert.deepEqual((await run('Delete records')).ids, [recordId]);

    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Download the OpenAPI file' }).click()]);
    const parts: Buffer[] = [];
    for await (const part of await file.createReadStream()) parts.push(part as Buffer);
    assert.equal((JSON.parse(Buffer.concat(parts).toString()) as { openapi: string }).openapi, '3.1.0');

    // One click never ends a script.
    const tokens = async (): Promise<number> => (await owner.send<{ tokens: unknown[] }>('GET', '/me/tokens')).tokens.length;
    await page.goto(`${stage.site.url}/account`);
    const question = page.getByRole('dialog', { name: 'Remove the token Flow?' });
    await page.getByRole('button', { name: 'Remove Flow' }).click();
    await question.getByRole('button', { name: 'Cancel' }).click();
    assert.equal(await tokens(), 1);
    await page.getByRole('button', { name: 'Remove Flow' }).click();
    await question.getByRole('button', { name: 'Remove', exact: true }).click();
    await page.getByText('No API tokens yet.').waitFor();
    assert.equal(await tokens(), 0);
  },
};
