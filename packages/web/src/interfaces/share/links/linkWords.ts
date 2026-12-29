import { VIEW_LINK, list, locale, t, tCount } from '@toastable/shared';
import type { SharedField, SharedTable, ViewLinkSummary } from '@toastable/shared';
import { quotedList } from '../../../parts/quoted.ts';

const pad = (value: number, size = 2): string => String(value).padStart(size, '0');
const dayOf = (at: Date): string => `${pad(at.getFullYear(), 4)}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
/** What the app suggests as the last day. */
export const suggestedDay = (now = new Date()): string => dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + VIEW_LINK.days));
/** A link is open up to the end of its last day, as the clock of this device shows it. */
export const endOf = (day: string): string => { const [year = 0, month = 1, date = 1] = day.split('-').map(Number); return new Date(year, month - 1, date + 1).toISOString(); };
export const lastDayOf = (moment: string): string => dayOf(new Date(Date.parse(moment) - 1));

export const endText = ({ expiresAt }: Pick<ViewLinkSummary, 'expiresAt'>): string =>
  (expiresAt === null ? t('without an end') : t('until {day}', { day: new Date(`${lastDayOf(expiresAt)}T12:00`).toLocaleDateString(locale(), { dateStyle: 'medium' }) }));
export const openedText = ({ opened }: Pick<ViewLinkSummary, 'opened'>): string => (opened === 0 ? t('never opened') : tCount(opened, 'opened once', 'opened {count} times'));
export const stateOf = ({ isOn, problem }: Pick<ViewLinkSummary, 'isOn' | 'problem'>): { text: string; isOpen: boolean } =>
  (!isOn ? { text: t('Switched off'), isOpen: false } : problem !== null ? { text: t('Closed. {problem}.', { problem }), isOpen: false } : { text: t('Open|state'), isOpen: true });
export const addressOf = (origin: string, secret: string): string => `${origin}/v#${secret}`;

/** In a list of links: what people can do with it besides looking. null: nothing. */
export const rightsText = ({ mayChange, mayDelete }: Pick<ViewLinkSummary, 'mayChange' | 'mayDelete'>): string | null =>
  (mayDelete ? t('People can change something and move records to the trash.') : mayChange ? t('People can change something.') : null);
/** One sentence for each thing. Empty: they can only look. */
export function changesText({ fields, create, delete: canDelete }: SharedTable['changes']): string[] {
  return [...(fields.length > 0 ? [t('They fill in {fields}.', { fields: list(fields) })] : []), ...(create ? [t('They create records.')] : []), ...(canDelete ? [t('They move records to the trash.')] : [])];
}
/** A field, and what flows into it without being on the page. */
export const fieldText = ({ name, drawsOn }: SharedField): string => (drawsOn.length === 0 ? name : t('{field} (made from {sources})', { field: name, sources: list(drawsOn) }));
export const pagesText = ({ pages }: Pick<SharedTable, 'pages'>): string => t('On {pages}', { pages: quotedList(pages) });
