import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { NetworkAnswer, NetworkInput } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { FormError } from '../parts/FormError.tsx';
import { Failed, Loading } from '../parts/Loading.tsx';
import { TextField } from '../parts/TextField.tsx';
import { say } from '../parts/Toasts.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { useSubmit } from '../parts/useSubmit.ts';
import { NetworkOpen } from './NetworkOpen.tsx';
import { formOf, inputOf, isChanged } from './networkForm.ts';
import type { NetworkForm } from './networkForm.ts';
import { useNetwork } from './useNetwork.ts';
import styles from './Network.module.css';

const KINDS: readonly { kind: NetworkForm['kind']; title: string; text: string }[] = [
  { kind: 'off', title: t('Only this computer'), text: t('Nobody else can reach ShareTable, whatever address they try.') },
  { kind: 'certificate', title: t('Devices in the same network'), text: t('Over HTTPS with a certificate that ShareTable makes. Each device has to install it once. Also right for a private network (VPN) such as Tailscale.') },
  { kind: 'proxy', title: t('Through a program in front'), text: t('For a server on the internet. A program like Caddy or nginx has the real certificate and passes everything on. Only that program can connect.') },
];

const EXAMPLE = 'https://tables.example.com'; // no text

/** Who can reach the server besides this computer. */
export function Network() {
  const loaded = useLoad<NetworkAnswer>('admin-network', () => call('readNetwork'));
  if (loaded.state === 'loading') return <Loading what={t('Loading the network')} />;
  if (loaded.state === 'failed') return <Failed error={loaded.error} onRetry={loaded.reload} />;
  return <Form first={loaded.data} />;
}

function Form({ first }: { first: NetworkAnswer }) {
  const { now, settled, set } = useNetwork(first);
  const [form, setForm] = useState(() => formOf(first.network));
  const edit = (patch: Partial<NetworkForm>): void => { setForm((before) => ({ ...before, ...patch })); };
  const send = async (input: NetworkInput): Promise<void> => {
    setForm(formOf((await set(input)).network));
    say(input.kind === 'off' ? t('Only this computer can reach ShareTable now.') : t('Saved.'));
  };
  const wanted = inputOf(form);
  const { busy, submit, error, errorAt } = useSubmit(async () => { if (wanted) await send(wanted); });
  return (
    <section className={styles['section']} aria-label={t('Network')}>
      <h2>{t('Network')}</h2>
      <form className={styles['form']} noValidate onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <fieldset className={styles['kinds']}>
          <legend>{t('Who can reach ShareTable')}</legend>
          {KINDS.map(({ kind, title, text }) => (
            <label key={kind} className={styles['kind']}>
              <input type="radio" name="kind" checked={form.kind === kind} onChange={() => { edit({ kind }); }} />
              <span><span className={styles['title']}>{title}</span><span className={styles['small']}>{text}</span></span>
            </label>
          ))}
        </fieldset>
        {form.kind === 'proxy' && (
          <TextField label={t('Address that people type')} type="url" value={form.address} onChange={(address) => { edit({ address }); }} required autoComplete="off"
            placeholder={EXAMPLE} error={errorAt('address')} />
        )}
        {form.kind !== 'off' && (
          <TextField label={t('Port')} type="number" min={1} max={65_535} value={form.port} onChange={(port) => { edit({ port }); }} required autoComplete="off"
            hint={form.kind === 'proxy' ? t('Where the program in front connects.') : t('Any free one. The firewall of this computer has to let it in, for private networks only.')} error={errorAt('port')} />
        )}
        {form.kind === 'proxy' && (
          <TextField label={t('The program runs at')} value={form.from} onChange={(from) => { edit({ from }); }} autoComplete="off"
            hint={t('Empty: on this computer. Otherwise its address or network, for example 172.18.0.0/16.')} error={errorAt('from')} />
        )}
        {form.kind === 'proxy' && (
          <TextField label={t('More programs before it')} value={form.before} onChange={(before) => { edit({ before }); }} autoComplete="off"
            hint={t('Only if visitors come through another one first, such as Cloudflare: its networks, with spaces between them. Otherwise all its visitors count as one, and one of them can lock out the others.')}
            error={errorAt('before')} />
        )}
        <FormError>{error}</FormError>
        <div><Button look="main" type="submit" busy={busy} disabled={wanted === null || !isChanged(form, now.network)}>{t('Save')}</Button></div>
      </form>
      <NetworkOpen now={now} settled={settled} onNewCertificate={(port) => send({ kind: 'certificate', port, newAuthority: true })} />
    </section>
  );
}
