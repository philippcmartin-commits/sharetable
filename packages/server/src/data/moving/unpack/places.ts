import { extensionUseSchema, phrase } from '@sharetable/shared';
import type { ExtensionUse, Parcel, Said } from '@sharetable/shared';
import { createPlace } from '../../extensions/places.ts';
import { usedVersion } from '../../extensions/stored.ts';
import { unfit } from './fieldInput.ts';
import { fittingName, named } from './names.ts';
import { refusal, requestOf } from './pages.ts';
import type { Making } from './views.ts';

/** An extension belongs to a workspace, so a place in another one is empty until somebody chooses there. The tables and settings stay. */
export const withKnownExtension = <U extends Pick<ExtensionUse, 'extensionId' | 'version'>>({ store: { db }, baseId }: Pick<Making, 'store' | 'baseId'>, use: U): U =>
  (usedVersion(db, baseId, use) ? use : { ...use, extensionId: null });
export const NOT_HERE = phrase('Its extension is not in this workspace. Choose one there, and what it gets');

/** Extensions beside the tables, through the functions of a request. */
export function arrivePlaces(making: Making, places: NonNullable<Parcel['extensionPlaces']>): void {
  const { renewal, left, progress } = making;
  const seen = new Set<string>();
  for (const there of places) {
    progress.check();
    const where = fittingName(there.name, 'Extension'); // no text
    const lose = (why: Said): void => { left.add({ where, what: 'other', how: 'missing', why, original: there.use }); };
    if (seen.has(there.id)) { lose(phrase('Another place for an extension has the same ID')); continue; }
    seen.add(there.id);
    const parsed = extensionUseSchema.safeParse(renewal.inside(there.use));
    if (!parsed.success) { lose(unfit(parsed.error)); continue; }
    const use = withKnownExtension(making, parsed.data);
    const problem = refusal(() => { createPlace(requestOf(making), { name: where, use }, () => undefined, renewal.id('extensionPlace', there.id)); });
    if (problem !== null) { lose(problem); continue; }
    named(left, 'other', where, there.name, where);
    if (parsed.data.extensionId !== null && use.extensionId === null) left.add({ where, what: 'other', how: 'changed', why: NOT_HERE });
  }
}
