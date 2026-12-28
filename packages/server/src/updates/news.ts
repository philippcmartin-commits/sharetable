import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { speech } from '@sharetable/shared';
import type { InstalledVersion, Language, NewsAnswer, NewsVersion } from '@sharetable/shared';
import { readChangelog } from './changelog.ts';

interface NewsOptions {
  /** `CHANGELOG.md`. */ file: string; /** With `de.json` and `fr.json`: each line in this language, below the English one. */ translations: string;
  /** null: from the source. */ installed: string | null; onError(error: unknown): void;
}

/** What each version brought. Read once, because the file belongs to the program and changes with it. */
export class News {
  readonly #options: NewsOptions;
  #versions: NewsVersion[] | null = null;
  readonly #translated = new Map<Language, NewsAnswer>();
  constructor(options: NewsOptions) { this.#options = options; }

  /** In the language of whoever asks. A line that was changed since it was translated is not found any more, and stays English. */
  get answer(): NewsAnswer {
    const { language } = speech();
    const { installed, translations, onError } = this.#options;
    if (language === 'en') return { installed, versions: this.#all, isPartlyEnglish: false };
    const known = this.#translated.get(language);
    if (known) return known;
    let words = new Map<string, unknown>();
    try { words = new Map(Object.entries(JSON.parse(readFileSync(join(translations, `${language}.json`), 'utf8')) as object)); } catch (error) { onError(error); }
    let isPartlyEnglish = false;
    const versions = this.#all.map((version) => ({ ...version, sections: version.sections.map(({ kind, lines }) => ({ kind, lines: lines.map(({ text, step }) => {
      const found = words.get(text);
      if (typeof found === 'string') return { text: found, step };
      isPartlyEnglish = true;
      return { text, step };
    }) })) }));
    const answer = { installed, versions, isPartlyEnglish };
    this.#translated.set(language, answer);
    return answer;
  }
  /** `since`: when the account was made. */
  installedFor(since: string): Omit<InstalledVersion, 'reportsTo'> {
    const { installed } = this.#options;
    const date = installed === null ? null : this.#all.find(({ version }) => version === installed)?.date;
    return { version: installed, isUpdate: Boolean(date) && since.slice(0, 10) < String(date) };
  }
  get #all(): NewsVersion[] {
    if (this.#versions) return this.#versions;
    const { file, installed, onError } = this.#options;
    let all: NewsVersion[] = [];
    // `check-docs` looks after the form. Somebody's own version with a mistake in it still has to run.
    try { all = readChangelog(readFileSync(file, 'utf8')); } catch (error) { onError(error); }
    return this.#versions = all.filter(({ version }) => version !== null || installed === null);
  }
}
