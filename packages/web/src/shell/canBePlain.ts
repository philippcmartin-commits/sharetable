import type { Place } from '../state/place.ts';

/** Where "Only this page" makes sense: something to look at, not to set up. */
export const canBePlain = (place: Place): boolean => (place.page === 'interface' ? place.pageId !== null && !place.isBuilding : place.page === 'base' && (place.part === 'tables' || place.part === 'extension'));
