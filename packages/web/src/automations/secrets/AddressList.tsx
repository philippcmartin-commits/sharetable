import { MOST_ALLOWED_ADDRESSES, t } from '@sharetable/shared';
import { Button } from '../../parts/Button.tsx';
import { FormError } from '../../parts/FormError.tsx';
import { Failed, Loading } from '../../parts/Loading.tsx';
import { TextField } from '../../parts/TextField.tsx';
import { addressText } from './addresses.ts';
import type { Address } from './addresses.ts';
import type { AddressListState } from './useAddressList.ts';
import styles from './Secrets.module.css';

/** The inside of a form whose submit is that of `list`. `danger`: what somebody should know before they add one. */
export function AddressList({ list, empty, danger, button, example, onRemove }: {
  list: AddressListState; empty: string; danger: string; button: string; /** Of a device, and its port. */ example: readonly [host: string, port: string]; onRemove: (address: Address) => void;
}) {
  const { mayChange, loaded, all, busy, error, host, port } = list;
  return (
    <>
      {loaded.state === 'failed' && <Failed error={loaded.error} onRetry={loaded.reload} />}
      {loaded.state === 'loading' && <Loading what={t('Loading the addresses')} />}
      {all?.length === 0 && <p>{empty}</p>}
      {all && all.length > 0 && (
        <ul className={styles['list']} aria-label={t('Addresses')}>
          {all.map((one) => (
            <li key={addressText(one)}><span className={styles['name']}>{addressText(one)}</span>
              {mayChange && <Button look="quiet" icon="trash" aria-label={t('Remove {name}', { name: addressText(one) })} onClick={() => { onRemove(one); }}>{t('Remove')}</Button>}</li>
          ))}
        </ul>
      )}
      {!mayChange && <p className={styles['note']}>{t('Only people who manage the settings of this installation can change the list, because the network doesn\'t belong to one base.')}</p>}
      {mayChange && all && all.length < MOST_ALLOWED_ADDRESSES && (
        <div className={styles['add']} role="group" aria-label={t('Another address')}>
          <p className={styles['title']}>{t('Another address')}</p>
          <p className={styles['warning']}>{danger}</p>
          <div className={styles['fields']}>
            <TextField label={t('Host')} value={host.value} autoComplete="off" spellCheck={false} placeholder={example[0]} onChange={host.onChange} error={host.error} />
            <TextField label={t('Port')} value={port.value} inputMode="numeric" autoComplete="off" placeholder={example[1]} onChange={port.onChange} error={port.error} />
          </div>
          <div><Button type="submit" icon="plus" busy={busy}>{button}</Button></div>
          <FormError>{error}</FormError>
        </div>
      )}
      {all && all.length >= MOST_ALLOWED_ADDRESSES && mayChange && <p className={styles['note']}>{t('There can be {number} addresses. Remove one to add another.', { number: MOST_ALLOWED_ADDRESSES })}</p>}
    </>
  );
}
