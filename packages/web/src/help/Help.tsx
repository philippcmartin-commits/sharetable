import { use, useEffect, useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import { RichText } from '../parts/RichText.tsx';
import { TextField } from '../parts/TextField.tsx';
import { Go } from '../shell/Go.tsx';
import { languageNow } from '../state/language.ts';
import { usePlace } from '../state/place.ts';
import { bodyOf, GROUPS, loadTexts, searchTopics, TOPICS } from './topics.ts';
import styles from './Help.module.css';

/** Asked for together with this file, so the page appears once, with its text. */
const loading = loadTexts(languageNow());
/** The help page: the list of topics on the left, the text on the right. Under 700 px the list comes first, and once a topic was chosen its text. */
export default function Help({ hasNews }: { /** The person may read what each version brought. */ hasNews: boolean }) {
  const texts = use(loading);
  const place = usePlace();
  const topicId = place.page === 'help' ? place.topic : null;
  const [search, setSearch] = useState('');
  const shown = searchTopics(TOPICS, texts, search);
  const topic = TOPICS.find(({ id }) => id === topicId) ?? TOPICS[0];
  const heading = useRef<HTMLHeadingElement>(null);
  // Like the window of a record: the new text is the first thing a screen reader says.
  useEffect(() => { heading.current?.focus(); }, [topic?.id]);
  return (
    <div className={styles['help']} data-chosen={topicId !== null}>
      <nav aria-label={t('Help topics')} className={styles['list']}>
        <TextField label={t('Search')} hint={t('Looks in titles and texts.')} value={search} onChange={setSearch} autoComplete="off" />
        {GROUPS.map((group) => {
          const inside = shown.filter(({ who }) => who === group.who);
          return inside.length === 0 ? null : (
            <section key={group.who} aria-label={group.name}>
              <h2>{group.name}</h2>
              <ul>
                {inside.map((one) => (
                  <li key={one.id}>
                    <Go to={{ page: 'help', topic: one.id }} current={one.id === topic?.id} className={styles['entry']}>{one.title}</Go>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
        {hasNews && search === '' && <Go to={{ page: 'whatsNew' }} className={styles['entry']}>{t('What’s new in ShareTable')}</Go>}
        {shown.length === 0 && <p className={styles['note']}>{t('No page matches. Try another word.')}</p>}
      </nav>
      {topic && (
        <article className={styles['text']} aria-label={topic.title}>
          <h1 ref={heading} tabIndex={-1}>{topic.title}</h1>
          {topicId !== null && topic.id !== topicId && <p className={styles['note']}>{t('There is no help page called “{topic}”. This is the first one.', { topic: topicId })}</p>}
          <RichText text={bodyOf(texts.get(topic.id) ?? '')} />
        </article>
      )}
    </div>
  );
}
