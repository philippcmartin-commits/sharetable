import { expect, it } from 'vitest';
import type { InterfaceSummary } from '@sharetable/shared';
import { refused } from '../automationApi/office.ts';
import { studio } from './studio.ts';

it('an interface has a picture from the drawings that exist, and whether somebody may share it', async () => {
  const s = await studio();
  const of = async (who: string) => ((await s.must(who, 'GET', s.all)).interfaces as InterfaceSummary[]).map(({ picture, canShare }) => ({ picture, canShare }));
  expect([await of('ada'), await of('guest')]).toEqual([[{ picture: null, canShare: true }], [{ picture: null, canShare: false }]]);
  await s.must('ada', 'PATCH', s.inPortal, { picture: { icon: 'people', color: 'green' } });
  // Whoever changes something else leaves it alone.
  await s.must('ada', 'PATCH', s.inPortal, { name: 'Client portal' });
  expect(await of('guest')).toEqual([{ picture: { icon: 'people', color: 'green' }, canShare: false }]);
  await refused(s.send('ada', 'PATCH', s.inPortal, { picture: { icon: 'https://example.com/a.png', color: 'green' } }), 'invalidRequest');
  await s.must('ada', 'PATCH', s.inPortal, { picture: null });
  expect(await of('guest')).toEqual([{ picture: null, canShare: false }]);
  // Building is not sharing.
  await s.person('ben', 'creator');
  expect(await of('ben')).toEqual([{ picture: null, canShare: false }]);
});
