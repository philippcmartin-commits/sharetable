import { useState } from 'react';
import { LANGUAGES, isLanguage, t } from '@sharetable/shared';
import type { Language } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Labelled } from '../parts/TextField.tsx';
import { say, tell } from '../parts/Toasts.tsx';
import { changeLanguage, languageNow } from '../state/language.ts';
import { loadSession } from '../state/session.ts';
import styles from './LanguageChoice.module.css';

const ALL = Object.entries(LANGUAGES) as [Language, string][];
const BROWSER = 'browser';

/** In the own account. `chosen` null: as the browser. */
export function LanguageSection({ chosen }: { chosen: Language | null }) {
  const [busy, setBusy] = useState(false);
  const choose = async (language: Language | null): Promise<void> => {
    setBusy(true);
    try {
      await call('chooseLanguage', { body: { language } });
      // Then the page is loaded again.
      if (changeLanguage(language)) return;
      await loadSession();
      say(t('Saved.'));
    } finally { setBusy(false); }
  };
  return (
    <section className={styles['section']} aria-labelledby="language-title">
      <h2 id="language-title">{t('Language')}</h2>
      <Labelled label={t('Language of the app')} hint={t('Only for you, on every device where you are signed in. Emails to you use it, too. What people have written stays as it is.')}>
        {(ids) => (
          <select {...ids} className={styles['select']} disabled={busy} value={chosen ?? BROWSER} onChange={({ target: { value } }) => { tell(choose(isLanguage(value) ? value : null)); }}>
            <option value={BROWSER}>{t('As in the browser')}</option>
            {ALL.map(([language, name]) => <option key={language} value={language} lang={language}>{name}</option>)}
          </select>
        )}
      </Labelled>
    </section>
  );
}
/** For whoever isn't signed in: below the card. Each language calls itself by its own name, so it is found by whoever doesn't read this one. */
export const LanguageLine = () => (
  <nav className={styles['line']} aria-label={t('Language')}>
    {ALL.map(([language, name]) => (
      <button key={language} type="button" lang={language} aria-pressed={language === languageNow()} onClick={() => { changeLanguage(language); }}>{name}</button>
    ))}
  </nav>
);
