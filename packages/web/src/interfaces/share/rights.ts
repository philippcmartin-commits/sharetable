import type { InterfaceSummary } from '@sharetable/shared';
import { may } from '../../structure/rights.ts';

export const mayOpenLinks = (inside: InterfaceSummary): boolean => may(inside, 'interface.share');
/** Giving roles and opening it to everybody with a link are two rights. Whoever gives roles also sees the links and can close them. */
export const mayShare = (inside: InterfaceSummary): boolean => inside.canShare || mayOpenLinks(inside);
