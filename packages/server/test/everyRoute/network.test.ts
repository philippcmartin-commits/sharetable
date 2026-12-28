import { expect, it } from 'vitest';
import { JOIN_CERTIFICATE } from '@sharetable/shared';
import type { NetworkRouteName } from '@sharetable/shared';
import { ACTORS, newSite } from './cast.ts';
import { everyRoute, installation } from './matrix.ts';
import type { Case } from './matrix.ts';

/** Nothing is opened here: this server has no door. The real one is in `test/network`. */
const cases: Record<NetworkRouteName, Case> = {
  readStatus: { expected: installation('settings'), request: () => ['/status'] },
  readNetwork: { expected: installation('settings'), request: () => ['/network'] },
  setNetwork: { alone: true, expected: installation('settings'), request: () => ['/network', { kind: 'proxy', port: 4343, address: 'https://tables.example.com' }] },
};
everyRoute(cases);

/** The one address that only the door with an own certificate has. What it answers there is in `test/network/joining.test.ts`. */
it('nobody learns from the server for this computer that there is a certificate to join', async () => {
  const site = await newSite();
  for (const actor of ACTORS) {
    const { url, headers } = site.as(actor);
    const [asked, nowhere] = await Promise.all([JOIN_CERTIFICATE, '/join/nothing'].map(async (path) => {
      const answer = await fetch(`${url}${path}`, { headers });
      return { status: answer.status, type: answer.headers.get('content-type'), code: (await answer.json() as { error: { code: string } }).error.code };
    }));
    expect(asked, actor).toEqual({ status: 404, type: 'application/json; charset=utf-8', code: 'notFound' });
    expect(asked, actor).toEqual(nowhere);
  }
  await site.stop();
});
