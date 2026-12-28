import { currentPlace } from '../state/place.ts';
import { signedInAs } from '../state/session.ts';
import { createStore, useStore } from '../state/store.ts';
import { ReportWindow } from './ReportButton.tsx';
import { whereIs } from './where.ts';

/** Where the person was when they chose "Report a problem". */
const asked = createStore<string | null>(null);
export const askReport = (): void => { asked.set(whereIs(currentPlace())); };

/** Beside the sidebar and not in it, because that goes away in a narrow window. */
export function ReportAsked() {
  const where = useStore(asked);
  const installed = signedInAs()?.installed;
  return where !== null && installed?.reportsTo ? <ReportWindow error={null} where={where} version={installed.version} to={installed.reportsTo} onClose={() => { asked.set(null); }} /> : null;
}
