import { request } from 'node:http';
import { expect, it } from 'vitest';
import { PASSWORD } from '../accounts/world.ts';
import { office } from '../automationApi/office.ts';

/** Sends half a file, waits for `between`, sends the rest. */
function halfway(url: string, path: string, headers: Record<string, string>, between: () => Promise<unknown>): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const asked = request(`${url}/api/v1${path}`, { method: 'POST', agent: false, headers: { ...headers, 'content-type': 'multipart/form-data; boundary=xx' } }, (response) => {
      let text = '';
      response.on('data', (part) => { text += part; }).on('end', () => { resolve({ status: response.statusCode ?? 0, text }); });
    }).on('error', reject);
    asked.write(`--xx\r\ncontent-disposition: form-data; name="file"; filename="a.txt"\r\ncontent-type: text/plain\r\n\r\n${'a'.repeat(100_000)}`);
    setTimeout(() => { between().then(() => { asked.end(`${'b'.repeat(100_000)}\r\n--xx--\r\n`); }, reject); }, 300);
  });
}
it.each(['nothing', 'password entered again', 'role', 'session', 'suspended', 'token'])('an upload that goes on after this was taken away leaves nothing behind: %s', async (what) => {
  const o = await office();
  const ben = await o.person('ben', 'editor');
  const files = (await o.must('ada', 'POST', `${o.inBase}/tables/${o.tasks}/fields`, { name: 'Files', type: 'attachment', options: {} })).id;
  const record = await o.add(o.tasks, { [o.name]: 'one' });
  const { csrfToken } = await o.signIn('ben');
  const token = what === 'token' ? await o.must('ada', 'POST', '/me/tokens', { name: 'T', baseIds: [o.base], canWrite: true }) : null;
  await o.must('ada', 'POST', '/session/confirm', { password: PASSWORD });
  const url = o.running.url;
  const headers = what === 'token' ? { authorization: `Bearer ${token?.secret}` } : { origin: url, cookie: o.cookieOf('ben'), 'x-csrf-token': csrfToken };
  const { status, text } = await halfway(url, `${o.records(o.tasks)}/${record}/fields/${files}/attachments`, headers as Record<string, string>, async () => {
    if (what === 'role') await o.must('ada', 'PUT', `${o.inBase}/access`, { principal: { type: 'user', id: ben }, scope: { level: 'base', id: o.base }, role: 'viewer' });
    if (what === 'password entered again') await o.must('ben', 'POST', '/session/confirm', { password: PASSWORD });
    if (what === 'session') await o.must('ben', 'DELETE', '/session');
    if (what === 'suspended') await o.must('ada', 'PATCH', `/users/${ben}`, { suspended: true });
    if (what === 'token') o.db.exec('DELETE FROM api_tokens');
  });
  const cell = (await o.must('ada', 'POST', `${o.records(o.tasks)}/query`, {})).records[0].fields[files];
  expect(cell?.length ?? 0).toBe(what === 'nothing' || what === 'password entered again' ? 1 : 0);
}, 30_000);

it('an export that is ready cannot be read once the role is taken away', async () => {
  const o = await office();
  const ben = await o.person('ben', 'creator');
  await o.must('ada', 'PUT', `${o.inBase}/permissions`, { principal: { type: 'user', id: ben }, scope: { level: 'base', id: o.base }, permission: 'export' });
  await o.signIn('ben');
  await o.must('ben', 'POST', '/session/confirm', { password: PASSWORD });
  await o.add(o.tasks, { [o.name]: 'one' });
  const view = (await o.must('ada', 'GET', o.inBase)).tables.find((one: any) => one.id === o.tasks).views[0].id;
  const made = await o.send('ben', 'POST', `${o.inBase}/tables/${o.tasks}/exports`, { viewId: view });
  await new Promise((resolve) => { setTimeout(resolve, 500); });
  const before = await fetch(`${o.running.url}/api/v1${o.inBase}/tables/${o.tasks}/exports/${made.body.id}`, { headers: { cookie: o.cookieOf('ben') } });
  await before.text();
  await o.must('ada', 'PUT', `${o.inBase}/access`, { principal: { type: 'user', id: ben }, scope: { level: 'base', id: o.base }, role: 'viewer' });
  const file = await fetch(`${o.running.url}/api/v1${o.inBase}/tables/${o.tasks}/exports/${made.body.id}`, { headers: { cookie: o.cookieOf('ben') } });
  expect(file.status).not.toBe(200);
}, 30_000);
