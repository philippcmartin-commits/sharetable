import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { root } from '../files.ts';
import { Client } from './client.ts';
import { PEOPLE, addDemoData } from './demoData.ts';
import type { Demo } from './demoData.ts';
import { fromSource } from './launch.ts';
import type { Launch, Launched } from './launch.ts';

/** A server of its own with invented data in a new folder, which is deleted again when it stops. */
export async function startDemo({ records = 200, port = 0, launch = fromSource(`${root}packages/web/dist`) }: { records?: number; port?: number; launch?: Launch } = {}): Promise<Launched & Demo & { data: string; ada: Client; ben: Client }> {
  const data = mkdtempSync(join(tmpdir(), 'sharetable-demo-'));
  const running = await launch(data, port);
  const stop = async (): Promise<void> => { await running.stop(); rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); rmSync(`${data}.key`, { force: true }); };
  try {
    const [ada, ben] = [new Client(running.url), new Client(running.url)];
    await ada.send('POST', '/setup', { code: running.setupCode, ...PEOPLE[0] });
    return { ...running, ...await addDemoData(ada, ben, records), data, ada, ben, stop };
  } catch (error) { await stop(); throw error; }
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { records: { type: 'string', default: '200' }, port: { type: 'string', default: '4310' } } });
  const demo = await startDemo({ records: Number(values.records), port: Number(values.port) });
  console.log(`${demo.url}/${demo.baseId}`);
  for (const { email, password } of PEOPLE) console.log(`${email}  ${password}`);
  process.on('SIGINT', () => { void demo.stop().then(() => process.exit(0)); });
}
