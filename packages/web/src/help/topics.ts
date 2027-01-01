/**
 * The topics of the help page and what the search finds. Their texts are Markdown files, `topics/<id>.md` in English and `topics/<language>/<id>.md` in the
 * others. The first line of a file is its title, the same as in this list; the tests in `packages/web/test/help` compare them.
 * Every button and limit the texts name stands in the app; nothing here describes a plan.
 */
import { t } from '@toastable/shared';
import type { Language } from '@toastable/shared';

type Who = 'everybody' | 'builders' | 'admins';
interface Topic { id: string; title: string; who: Who }

/** In the order of the list on the page. Everybody can read all of it, also what is for admins. */
export const TOPICS = [
  { id: 'start', title: t('Start here'), who: 'everybody' },
  { id: 'signing-in', title: t('Signing in'), who: 'everybody' },
  { id: 'editing', title: t('Editing cells'), who: 'everybody' },
  { id: 'views', title: t('Views'), who: 'everybody' },
  { id: 'records', title: t('One record'), who: 'everybody' },
  { id: 'files', title: t('Files'), who: 'everybody' },
  { id: 'inbox', title: t('Notifications'), who: 'everybody' },
  { id: 'keyboard', title: t('Keyboard'), who: 'everybody' },
  { id: 'interfaces', title: t('Interfaces'), who: 'everybody' },
  { id: 'problems', title: t('When something fails'), who: 'everybody' },
  { id: 'fields', title: t('Fields'), who: 'builders' },
  { id: 'buttons', title: t('Buttons and conditions'), who: 'builders' },
  { id: 'dependencies', title: t('What uses a field'), who: 'builders' },
  { id: 'formulas', title: t('Formulas'), who: 'builders' },
  { id: 'links', title: t('Linked records'), who: 'builders' },
  { id: 'copying', title: t('Copying tables and fields'), who: 'builders' },
  { id: 'copying-bases', title: t('Duplicating a base'), who: 'builders' },
  { id: 'time-zones', title: t('Time zones'), who: 'builders' },
  { id: 'syncs', title: t('Syncs between bases'), who: 'builders' },
  { id: 'sync-links', title: t('Links in a synced table'), who: 'builders' },
  { id: 'forms', title: t('Forms'), who: 'builders' },
  { id: 'building-interfaces', title: t('Building interfaces'), who: 'builders' },
  { id: 'arranging-pages', title: t('Arranging pages'), who: 'builders' },
  { id: 'sharing-interfaces', title: t('Sharing an interface'), who: 'builders' },
  { id: 'interface-links', title: t('Interfaces by link'), who: 'builders' },
  { id: 'looks', title: t('Colours, logos and pictures'), who: 'builders' },
  { id: 'link-editing', title: t('Changing something by link'), who: 'builders' },
  { id: 'automations', title: t('Automations'), who: 'builders' },
  { id: 'telling', title: t('Messages from automations'), who: 'builders' },
  { id: 'scripts', title: t('Scripts'), who: 'builders' },
  { id: 'extensions', title: t('Extensions'), who: 'builders' },
  { id: 'csv', title: t('Importing CSV files'), who: 'builders' },
  { id: 'csv-export', title: t('Exporting as CSV'), who: 'builders' },
  { id: 'moving-in', title: t('Moving a base in and out'), who: 'builders' },
  { id: 'joining', title: t('Bringing others here'), who: 'admins' },
  { id: 'people', title: t('People'), who: 'admins' },
  { id: 'rights', title: t('Who may do what'), who: 'admins' },
  { id: 'snapshots-backups', title: t('Snapshots and backups'), who: 'admins' },
  { id: 'network', title: t('The network'), who: 'admins' },
  { id: 'ai', title: t('Programs with an AI'), who: 'admins' },
  { id: 'server', title: t('The server'), who: 'admins' },
  { id: 'updates', title: t('Versions and updates'), who: 'admins' },
] as const satisfies readonly Topic[];

/** The three groups of the list, in the order of the screen. */
export const GROUPS: readonly { who: Who; name: string }[] = [
  { who: 'everybody', name: t('For everybody') },
  { who: 'builders', name: t('For builders') },
  { who: 'admins', name: t('For admins') },
];

/** The whole file of each topic, by its ID. */
export type HelpTexts = ReadonlyMap<string, string>;
const FILES: Record<Language, () => Promise<{ default: Record<string, string> }>> = { en: () => import('./texts/en.ts'), de: () => import('./texts/de.ts'), fr: () => import('./texts/fr.ts') };
/** All topics in one language, because the search looks in all of them. The other languages are not loaded. */
export async function loadTexts(language: Language): Promise<HelpTexts> {
  const files = (await FILES[language]()).default;
  return new Map(Object.entries(files).map(([path, text]) => [path.replace(/^.*\/|\.md$/g, ''), text]));
}

/** The file without its title line, which the page draws as its heading, and without the last line of a translation, which says what it was made from. */
export const bodyOf = (text: string): string => text.replace(/^#[^\n]*\n/, '').replace(/\n<!-- from \w+ -->\s*$/, '');

/** Nobody has to know how an accent or an apostrophe is typed. */
const plain = (text: string): string => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('’', '\'');
/** What the search finds: a topic in whose title or text every word of the search stands. */
export function searchTopics<T extends Topic>(topics: readonly T[], texts: HelpTexts, search: string): readonly T[] {
  const words = plain(search).split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) return topics;
  return topics.filter(({ id, title }) => {
    const whole = plain(`${title} ${bodyOf(texts.get(id) ?? '')}`);
    return words.every((word) => whole.includes(word));
  });
}
