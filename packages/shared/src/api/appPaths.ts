/*
 * Addresses inside the app: what stands in the address bar. The server answers them with the page of the app, and `packages/web/src/state/place.ts`
 * says what they show. `/f` is the page for a form by link and `/v` the one for an interface by link, which `packages/web/src/main.tsx` shows without the app.
 * Only the server reads this. So it stands in a file of its own, and no page in a browser loads it.
 * IDs tell by their first letters what they are, so a place is /base/table/view/record with the end left out.
 */
const TABLES = /tbl[A-Za-z0-9]{14}(?:\/viw[A-Za-z0-9]{14})?(?:\/rec[A-Za-z0-9]{14})?/;
const AUTOMATIONS = /automations(?:\/wfl[A-Za-z0-9]{14})?(?:\/runs(?:\/run[A-Za-z0-9]{14})?)?/;
const SYNCS = /syncs(?:\/tbl[A-Za-z0-9]{14})?/;
/** `MOVE_SOURCES` in `packages/web/src/state/place.ts` has the same words. */
const MOVING_IN = /move-in\/wsp[A-Za-z0-9]{14}(?:\/(?:airtable|baserow|csv|zip))?/;
/** What was written in a workspace, and one of them in the editor. */
const EXTENSIONS = /extensions\/wsp[A-Za-z0-9]{14}(?:\/ext[A-Za-z0-9]{14})?/;
const HELP = /help(?:\/[a-z-]{1,40})?/;
const ADMIN = /admin(?:\/[a-z-]{1,40})?/;
const OVERVIEW = /overview(?:\/wsp[A-Za-z0-9]{14})?/;
const WORKSPACE_ACCESS = /access\/wsp[A-Za-z0-9]{14}/;
const PAGES = /i\/app[A-Za-z0-9]{14}(?:\/itf[A-Za-z0-9]{14}(?:\/pag[A-Za-z0-9]{14}(?:\/rec[A-Za-z0-9]{14})?)?)?/;
const IN_BASE = `app[A-Za-z0-9]{14}(?:/(?:trash|access|api|snapshots|arrival|exl[A-Za-z0-9]{14}|${SYNCS.source}|${AUTOMATIONS.source}|${TABLES.source}))?`;
const ALONE = /whats-new|setup|first-steps|join|invite|reset|account|sso/;
export const APP_PATH = new RegExp(`^/(?:|f|v|${HELP.source}|${ALONE.source}|${ADMIN.source}|${MOVING_IN.source}|${EXTENSIONS.source}|${OVERVIEW.source}|${WORKSPACE_ACCESS.source}|${PAGES.source}|${IN_BASE})$`);
