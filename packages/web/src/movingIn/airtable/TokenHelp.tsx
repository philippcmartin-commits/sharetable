import { Say } from '../../parts/Say.tsx';
import { t } from '@sharetable/shared';
import { RIGHTS, TOKEN_PAGE } from './airtableTexts.ts';
import styles from '../MovingIn.module.css';

/** For somebody who has never seen a token. */
export const TokenHelp = () => (
  <>
    <p className={styles['text']}>
      {t('A token is like a key that you make in Airtable for one purpose. With it ShareTable can read what you allow, and nothing else. It can’t change anything there. You make it once, and delete it when the base is here.')}
    </p>
    <ol className={styles['steps']}>
      <li>
        <Say text="Open <link>airtable.com/create/tokens</link> and sign in. Airtable calls it a “personal access token”."
          // no text: for the browser.
          link={(words) => <a href={TOKEN_PAGE} target="_blank" rel="noopener noreferrer nofollow">{words}</a>} />
      </li>
      <li>{t('Choose “Create token” and give it any name. If it asks when the token expires, 7 days are enough.')}</li>
      <li>{t('With “Add a base”, add only the bases you want to move.')}</li>
      <li>{t('With “Add a scope”, add these. Scopes are the rights of the token.')}
        <ul>{RIGHTS.map(({ right, what }) => <li key={right}><Say text="<code>{right}</code> for {what}" right={right} what={what} code={(words) => <code>{words}</code>} /></li>)}</ul>
      </li>
      <li>{t('Create it, copy it and paste it below. Airtable shows it only once.')}</li>
    </ol>
  </>
);
