import type { OverviewRouteName } from '@sharetable/shared';
import { everyRoute, own } from './matrix.ts';
import type { Case } from './matrix.ts';

const cases: Record<OverviewRouteName, Case> = {
  // Everybody may ask. Whoever sees no base whole learns no name; `test/overview` has what each of them gets.
  readOverview: { expected: own(), request: () => ['/overview'] },
};
everyRoute(cases);
