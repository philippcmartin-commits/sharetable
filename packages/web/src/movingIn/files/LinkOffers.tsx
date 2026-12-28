import { t } from '@sharetable/shared';
import { Button } from '../../parts/Button.tsx';
import { Check } from '../../structure/settings/Setting.tsx';
import { offerText } from './sheets.ts';
import type { LinkOffer } from './sheets.ts';
import styles from '../MovingIn.module.css';

const FEW = 3;
/** Columns whose values are the names of records in another file. Only linked if somebody says yes. */
export function LinkOffers({ offers, onLink }: { offers: readonly LinkOffer[]; onLink: (offers: readonly LinkOffer[], isTaken: boolean) => void }) {
  if (offers.length === 0) return null;
  const open = offers.filter(({ isTaken }) => !isTaken);
  return (
    <section className={styles['part']} aria-label={t('Links between the files')}>
      <h3>{t('Links between the files')}</h3>
      <p className={styles['text']}>{t('These columns have names of records in another file. As a link, each record leads to the other one. Otherwise the column stays as it is.')}</p>
      {offers.map((offer) => (
        <Check key={`${offer.file} ${offer.column}`} checked={offer.isTaken} onChange={(isTaken) => { onLink([offer], isTaken); }} hint={offerText(offer)}>
          {t('Link “{column}” of {from} to {to}', { column: offer.heading, from: offer.from.table, to: offer.to.table })}
        </Check>
      ))}
      {offers.length > FEW && open.length > 0 && <div><Button onClick={() => { onLink(open, true); }}>{t('Link all of them')}</Button></div>}
    </section>
  );
}
