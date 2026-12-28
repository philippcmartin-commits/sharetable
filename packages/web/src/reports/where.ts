import type { Place } from '../state/place.ts';

/** The sections of `admin/Admin.tsx`. Another word in the address is something that somebody typed. */
const SECTIONS = ['users', 'groups', 'roles', 'managers', 'audit', 'server', 'backups', 'network', 'settings', 'sign-in', 'email', 'ai'];
/** The name of the screen for an error report, in our own words: never an address, an ID, or what stands behind the "#". */
export function whereIs(place: Place): string {
  switch (place.page) {
    // no text
    case 'base': return [`base, ${place.part}`, place.recordId !== null && 'a record is open', place.runs !== null && 'history of runs'].filter(Boolean).join(', ');
    // no text
    case 'interface': return [place.isBuilding ? 'interface, being built' : 'interface', place.recordId !== null && 'a record is open'].filter(Boolean).join(', ');
    case 'admin': return SECTIONS.includes(place.section) ? `admin, ${place.section}` : 'admin';
    case 'movingIn': return place.from === null ? 'movingIn' : `movingIn, ${place.from}`;
    default: return place.page;
  }
}
