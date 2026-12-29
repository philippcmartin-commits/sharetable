import { useState } from 'react';
import { t } from '@toastable/shared';
import type { ViewLinkPreview } from '@toastable/shared';
import { LinkView } from '../../link/LinkView.tsx';
import { NOWHERE } from '../../link/place.ts';
import type { PlaceByLink } from '../../link/place.ts';
import { changesText } from './linkWords.ts';
import { WhatTheyGet } from './WhatTheyGet.tsx';
import styles from './Links.module.css';

/** The pages through a link for half an hour, and in words what can be read and changed there. */
export function AsStranger({ shown: { secret, tables, extensions } }: { shown: ViewLinkPreview }) {
  const [at, setAt] = useState<PlaceByLink>({ pageId: null, spot: NOWHERE });
  const isChanging = tables.some(({ changes }) => changesText(changes).length > 0);
  return (
    <>
      <section className={styles['stage']} aria-label={t('The pages as strangers see them')}><LinkView secret={secret} at={at} go={setAt} /></section>
      {isChanging && <p className={styles['soft']}>{t('Here nothing can be changed, so that nobody writes into the tables by trying it out.')}</p>}
      <WhatTheyGet tables={tables} extensions={extensions} />
    </>
  );
}
