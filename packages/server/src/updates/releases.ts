import { compareVersions, cutShort, isSameLine } from '@sharetable/shared';
import type { NewerVersion } from '@sharetable/shared';
import { isTrueAt, textAt } from '../moving/airtable/loose.ts';
import { pageOf } from './project.ts';
import type { Project } from './project.ts';

/** One released version, as it is kept. The address isn't: it is made from the version. */
export interface Release { version: string; date: string | null; text: string }

/** More than the notes of any version should have. */
const MOST_TEXT = 20_000;

/** Out of GitHub's list. What others wrote is cut and cleaned here, and shown as text later. null: this is no list. */
export function releasesIn(value: unknown): Release[] | null {
  if (!Array.isArray(value)) return null;
  const found = new Map<string, Release>();
  for (const one of value as unknown[]) {
    // Whoever may publish decides what a draft or a trial version is called, so only the marks count.
    if (isTrueAt(one, 'draft') || isTrueAt(one, 'prerelease')) continue;
    const version = /^v(\d{1,5}\.\d{1,5}\.\d{1,5})$/.exec(textAt(one, 'tag_name') ?? '')?.[1];
    if (version && !found.has(version)) found.set(version, { version, date: dayIn(textAt(one, 'published_at')), text: cleaned(textAt(one, 'body') ?? '') });
  }
  return [...found.values()].sort((a, b) => compareVersions(b.version, a.version));
}
const dayIn = (text = ''): string | null => (/^\d{4}-\d{2}-\d{2}T/.test(text) && !Number.isNaN(Date.parse(text)) ? text.slice(0, 10) : null);
/** Without signs that nobody sees, or that turn the direction of what stands around them. */
const cleaned = (text: string): string => cutShort(text.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, ''), MOST_TEXT).trim();

export const newerThan = (installed: string, releases: readonly Release[], project: Project): NewerVersion[] => releases.filter(({ version }) => compareVersions(version, installed) > 0).map(({ version, date, text }) => ({
  version, date, text, isSecurity: /^#{1,6}[ \t]+Security[ \t]*$/im.test(text), isRepair: isSameLine(version, installed), address: `${pageOf(project)}/releases/tag/v${version}`,
}));
