import type { BaseDescription } from '@sharetable/shared';
import { may } from '../../structure/rights.ts';
import { RIGHTS } from './guarded.ts';
import type { Guarded } from './guarded.ts';

/** The steps that this person can't write in this base. */
export const closedKinds = (base: Pick<BaseDescription, 'permissions'>): Guarded[] => (Object.keys(RIGHTS) as Guarded[]).filter((kind) => !may(base, RIGHTS[kind]));
