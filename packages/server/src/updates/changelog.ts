import { compareVersions, NEWS_KINDS } from '@sharetable/shared';
import type { NewsKind, NewsSection, NewsVersion } from '@sharetable/shared';

export const NEWS_TITLES: Readonly<Record<NewsKind, string>> = { new: 'New', changed: 'Changed', fixed: 'Fixed', security: 'Security' };
const UNRELEASED = 'Not released yet';

/**
 * Reads `CHANGELOG.md`. Its form stands at its top and is kept strictly: people read it in the app and on GitHub, and a line that is left out silently would be missed by nobody.
 * What stands before the first version is for whoever writes the file.
 */
export function readChangelog(text: string): NewsVersion[] {
  const versions: NewsVersion[] = [];
  let section: NewsSection | null = null;
  const endSection = (line: number): void => { if (section?.lines.length === 0) throw problem(line, `Nothing stands below “${NEWS_TITLES[section.kind]}”`); };
  const endVersion = (line: number): void => {
    endSection(line);
    const version = versions.at(-1);
    if (version?.version && version.sections.length === 0) throw problem(line, `Nothing is said about version ${version.version}`);
  };
  const lines = text.replaceAll('\r\n', '\n').split('\n');
  lines.forEach((content, index) => {
    const line = index + 1;
    if (content.startsWith('## ')) {
      endVersion(line);
      section = null;
      versions.push(versionIn(content.slice(3), versions.at(-1), line));
      return;
    }
    const version = versions.at(-1);
    if (!version || content.trim() === '') return;
    if (content.startsWith('### ')) {
      endSection(line);
      const kind = NEWS_KINDS.find((one) => NEWS_TITLES[one] === content.slice(4));
      if (!kind) throw problem(line, `“${content.slice(4)}” is no heading for changes. Known: ${Object.values(NEWS_TITLES).join(', ')}`);
      const last = version.sections.at(-1)?.kind;
      if (last && NEWS_KINDS.indexOf(last) >= NEWS_KINDS.indexOf(kind)) throw problem(line, `“${NEWS_TITLES[kind]}” can't come after “${NEWS_TITLES[last]}”`);
      section = { kind, lines: [] };
      version.sections.push(section);
      return;
    }
    if (!section) throw problem(line, 'A change needs a heading such as “### New” above it');
    if (!content.startsWith('- ') || content.slice(2).trim() === '') throw problem(line, 'Each change is one line that begins with “- ”');
    section.lines.push(changeIn(content.slice(2).trim(), line));
  });
  endVersion(lines.length);
  if (!versions.some(({ version }) => version !== null)) throw problem(lines.length, 'The file names no version');
  return versions;
}

function versionIn(title: string, above: NewsVersion | undefined, line: number): NewsVersion {
  if (title === UNRELEASED) {
    if (above) throw problem(line, `“${UNRELEASED}” stands on top, and only once`);
    return { version: null, date: null, sections: [] };
  }
  const [, version, date] = /^(\d{1,5}\.\d{1,5}\.\d{1,5}) \((\d{4}-\d{2}-\d{2})\)$/.exec(title) ?? [];
  if (!version || !date) throw problem(line, `“${title}” has to look like “0.2.0 (2027-01-15)”`);
  if (!isDay(date)) throw problem(line, `There is no day ${date}`);
  if (above?.version && compareVersions(above.version, version) <= 0) throw problem(line, `Version ${version} can't stand below ${above.version}`);
  return { version, date, sections: [] };
}
function changeIn(content: string, line: number): NewsSection['lines'][number] {
  const [, text, step] = /^(.*\S) \(step (\d{1,4})\)$/.exec(content) ?? [];
  // A step written in another way would be read by nobody, and somebody would take this change alone.
  if (/\(steps?\b/i.test(text ?? content)) throw problem(line, 'A step of the database is written as “(step 11)” at the end of the line, one for each line');
  return { text: text ?? content, step: step ? Number(step) : null };
}
const isDay = (date: string): boolean => { const ms = Date.parse(`${date}T00:00:00Z`); return !Number.isNaN(ms) && new Date(ms).toISOString().startsWith(date); };
const problem = (line: number, text: string): Error => new Error(`Line ${line}: ${text}`);

/** The steps that the file names, with the version each came with. */
export const stepsIn = (versions: readonly NewsVersion[]): Map<number, string | null> => new Map(
  versions.flatMap(({ version, sections }) => sections.flatMap(({ lines }) => lines.flatMap(({ step }) => (step === null ? [] : [[step, version] as const])))));
