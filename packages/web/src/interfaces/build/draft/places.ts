import { t } from '@sharetable/shared';
import type { BaseDescription, PageConfig, PageProblem } from '@sharetable/shared';

/** The groups of settings beside a page. A problem leads to one of them. */
export type Section = 'about' | 'records' | 'fields' | 'layout' | 'chart' | 'colors' | 'readers' | 'buttons' | 'open' | 'questions' | 'pages' | 'extension' | 'tables' | 'options';
/** `item`: on a dashboard, the item that has to be chosen first. */
export interface BuildPlace { item: number | null; section: Section }

const SECTIONS: Readonly<Record<string, Section>> = {
  tableId: 'records', filter: 'records', sort: 'records', fields: 'fields', detailPageId: 'open', layout: 'layout', color: 'colors', buttons: 'buttons', userFilters: 'readers', measure: 'chart',
    groupBy: 'chart', splitBy: 'chart', interval: 'chart', pageIds: 'pages', extensionId: 'extension', version: 'extension', sources: 'tables', settings: 'options',
};
export function placeOf(path: PageProblem['path'], config: PageConfig): BuildPlace {
  const isItem = path[0] === 'items' && typeof path[1] === 'number';
  const item = isItem ? Number(path[1]) : null;
  const inside = path.slice(isItem ? 2 : 0).filter((part) => part !== 'source' && part !== 'draft').map(String);
  if (config.type === 'form') return { item, section: inside.length > 0 ? 'questions' : 'about' };
  return { item, section: SECTIONS[inside[0] ?? ''] ?? 'about' };
}

interface FoundProblem { place: BuildPlace; /** Where it is. */ where: string; what: string }
const WHERE: Readonly<Record<Section, string>> = {
  about: t('Page'), records: t('Records'), fields: t('Fields'), layout: t('Layout'), chart: t('Numbers'), colors: t('Colours'), readers: t('Filters for readers'), buttons: t('Buttons'), open: t('Opened record'),
    questions: t('Questions'), pages: t('Pages'), extension: t('Extension'), tables: t('Tables and fields'), options: t('Settings of the extension'),
};
/** What is wrong, in words for the screen and with the way to it. The same thing is said once for each place. */
export function problemsIn(problems: readonly PageProblem[], config: PageConfig, base: Pick<BaseDescription, 'tables'>): FoundProblem[] {
  const found = problems.map(({ path, message }): FoundProblem => {
    const place = placeOf(path, config);
    const item = config.type === 'dashboard' && place.item !== null ? config.items[place.item] : undefined;
    const where = item ? `${item.title.trim() || t('Item {number}', { number: (place.item ?? 0) + 1 })}: ${WHERE[place.section]}` : WHERE[place.section];
    const name = questionName(path, config, base);
    const what = `${message.replace(/\.$/, '')}.`;
    return { place, where, what: name ? t('“{name}”: {what}', { name, what }) : what };
  });
  return found.filter((one, index) => found.findIndex((other) => other.where === one.where && other.what === one.what) === index);
}
/** In a form the place is the only thing that tells which question it is. */
function questionName(path: PageProblem['path'], config: PageConfig, base: Pick<BaseDescription, 'tables'>): string | undefined {
  if (config.type !== 'form' || path[0] !== 'fields' || typeof path[1] !== 'number') return undefined;
  const question = config.fields[path[1]];
  return question && (question.label || base.tables.find(({ id }) => id === config.tableId)?.fields.find(({ id }) => id === question.fieldId)?.name);
}
export const isProblemAt = (problems: readonly PageProblem[], config: PageConfig, { item, section }: BuildPlace): boolean =>
  problems.some(({ path }) => { const place = placeOf(path, config); return place.item === item && place.section === section; });
