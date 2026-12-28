import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { request } from 'node:https';
import { freePort } from '../launch.ts';
import { until } from '../stage.ts';
import type { Flow } from '../stage.ts';
import { PEOPLE } from '../demoData.ts';

/** Asks as a device that has installed exactly this certificate. */
const ask = (port: number, ca: string): Promise<number | string> => new Promise((resolve) => {
  request({ host: '127.0.0.1', port, path: '/', servername: 'studio-pc', ca, agent: false, headers: { host: `studio-pc:${port}` } }, (answer) => { answer.resume(); resolve(answer.statusCode ?? 0); })
    .on('error', (error) => { resolve((error as { code?: string }).code ?? error.message); }).end();
});
export const network: Flow = {
  name: 'the server says how it is doing, and lets others in over HTTPS until somebody closes the door', records: 60, sourceOnly: true,
  async run(stage) {
    const page = await stage.signIn('ada', '/admin/server');
    const ben = await stage.signIn('ben', stage.projects);
    const here = page.getByRole('region', { name: 'Who is here' });
    await until(async () => { await page.reload(); await here.waitFor(); return here.getByRole('listitem').allInnerTexts(); }, (people) => people.length === 2 && people.some((text) => text.includes('Ben')), 'Both are here');
    await ben.close();
    await page.getByText(/ of .*B$/).waitFor();

    await page.getByRole('link', { name: 'Network' }).click();
    const [port, other] = [await freePort(), await freePort()];
    await page.getByLabel('Devices in the same network').check();
    await page.getByLabel('Port').fill(String(port));
    await page.getByRole('button', { name: 'Save' }).click();
    const open = page.getByRole('region', { name: 'Addresses for others' });
    await open.getByText(`https://studio-pc:${port}`, { exact: true }).waitFor();
    await open.getByRole('img', { name: `QR code for https://studio-pc:${port}` }).waitFor();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download the certificate' }).click();
    const certificate = readFileSync(await (await download).path(), 'utf8');
    assert.equal(await ask(port, certificate), 200);

    // The app over HTTPS: the cookie, the live connection and saving work there too.
    const device = await stage.page({ width: 1380, height: 860 }, { ignoreHTTPSErrors: true });
    await device.goto(`https://localhost:${port}`);
    await device.getByLabel('Email').fill(PEOPLE[1].email);
    await device.getByLabel('Password').fill(PEOPLE[1].password);
    await device.getByRole('button', { name: 'Sign in' }).click();
    await device.getByRole('heading', { name: 'Workspaces' }).waitFor();
    const [first] = await stage.records();
    await device.goto(`https://localhost:${port}${stage.projects}`);
    await device.getByRole('grid').waitFor();
    await stage.site.ada.send('PATCH', `${stage.projectsApi}/records`, { records: [{ id: first?.id, fields: { [stage.fieldId('Title')]: 'Seen over HTTPS' } }] });
    await device.getByText('Seen over HTTPS').first().waitFor();
    await device.close();

    await page.getByLabel('Port').fill(String(other));
    await page.getByRole('button', { name: 'Save' }).click();
    await open.getByText(`https://studio-pc:${other}`, { exact: true }).waitFor();
    assert.deepEqual([await ask(other, certificate), await ask(port, certificate)], [200, 'ECONNREFUSED']);
    await page.getByRole('button', { name: 'Make a new one' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Make a new one' }).click();
    await until(() => ask(other, certificate), (answer) => typeof answer === 'string', 'The old certificate stops counting');
    await open.waitFor();

    await page.getByLabel('Only this computer').check();
    await page.getByRole('button', { name: 'Save' }).click();
    await open.waitFor({ state: 'detached' });
    await until(() => ask(other, certificate), (answer) => answer === 'ECONNREFUSED', 'The door is closed');
    await page.getByRole('link', { name: 'This server' }).click();
    await page.getByText('Off. The computer goes to sleep').waitFor();
  },
};
