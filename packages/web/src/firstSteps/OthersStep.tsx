import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { NetworkInput } from '@sharetable/shared';
import { InviteDialog } from '../admin/Invites.tsx';
import { LinkDialog } from '../admin/LinkDialog.tsx';
import type { MadeLink } from '../admin/LinkDialog.tsx';
import { PROBLEMS, USUAL_PORT } from '../admin/networkForm.ts';
import type { useNetwork } from '../admin/useNetwork.ts';
import { call } from '../api/call.ts';
import { CopyLink } from '../join/CopyLink.tsx';
import { Button } from '../parts/Button.tsx';
import { FormError } from '../parts/FormError.tsx';
import { Failed } from '../parts/Loading.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { useSubmit } from '../parts/useSubmit.ts';
import { Go } from '../shell/Go.tsx';
import styles from './FirstSteps.module.css';

const withCertificate = (port: number): NetworkInput => ({ kind: 'certificate', port, newAuthority: false });
const toNetwork = () => <Go to={{ page: 'admin', section: 'network' }}>{t('More choices under “Network”')}</Go>;

/** Opens the network with one click, then gives the link. */
export function OthersStep({ now, settled, set, mayInvite }: ReturnType<typeof useNetwork> & { mayInvite: boolean }) {
  const { network, problem, joinLink } = now;
  const { busy, submit, error } = useSubmit(() => set(withCertificate(network.kind !== 'off' && problem === 'portUsed' ? network.port + 1 : Number(USUAL_PORT))));
  if (network.kind === 'off') {
    return (
      <>
        <p>{t('Until now only this computer reaches ShareTable. With one click, computers and phones in the same network can come in too, for example in your office or at home. Everybody still needs an account.')}</p>
        <p>{t('The connection is encrypted with a certificate that ShareTable makes for itself. It isn’t opened to the internet.')}</p>
        <div className={styles['actions']}><Button look="main" busy={busy} onClick={submit}>{t('Let others in')}</Button></div>
        <FormError>{error}</FormError>
        <p className={styles['small']}>{toNetwork()}</p>
      </>
    );
  }
  if (!settled) return <p role="status">{t('Opening')}…</p>;
  return (
    <>
      {problem && <p role="status" className={styles['problem']}>{PROBLEMS[problem]}</p>}
      {problem === 'portUsed' && network.port < 65_535 && (
        <div className={styles['actions']}><Button look="main" busy={busy} onClick={submit}>{t('Try port {port}', { port: String(network.port + 1) })}</Button></div>
      )}
      <FormError>{error}</FormError>
      {joinLink !== null && (
        <>
          <p role="status">
            {t('ShareTable is open for others on this computer.')} {t('Whether another one gets through was not tried from here: the firewall of this computer has to allow port {port}.', { port: String(network.port) })}
            {' '}{t('The best test is to open the link on another computer.')}
          </p>
          {mayInvite && <InviteHere />}
          <h3>{t('Link to join')}</h3>
          <p>{t('For a computer of somebody who has an account already, for example your own second one.')}</p>
          <CopyLink link={joinLink} name={t('Link to join')} />
        </>
      )}
      <p className={styles['small']}>{toNetwork()}</p>
    </>
  );
}
function InviteHere() {
  const loaded = useLoad('first-steps-invites', async () => { const [{ groups }, invites] = await Promise.all([call('listGroups'), call('listInvites')]); return { groups, ...invites }; });
  const [isAsking, setAsking] = useState(false);
  const [link, setLink] = useState<MadeLink | null>(null);
  if (loaded.state === 'failed') return <Failed error={loaded.error} onRetry={loaded.reload} />;
  return (
    <>
      <h3>{t('Invite someone')}</h3>
      <p>{t('Each person gets a link of their own. It brings their computer here, and they make their account with it.')}</p>
      {loaded.data !== null && loaded.data.invites.length > 0 && <p className={styles['small']}>{t('Invited so far: {names}', { names: loaded.data.invites.map(({ email }) => email).join(', ') })}</p>}
      <div className={styles['actions']}><Button icon="plus" disabled={loaded.data === null} onClick={() => { setAsking(true); }}>{t('Invite someone')}</Button></div>
      {isAsking && loaded.data && <InviteDialog groups={loaded.data.groups} canMail={loaded.data.canMail} canJoin onClose={() => { setAsking(false); }} onMade={(made) => { setAsking(false); setLink(made); loaded.reload(); }} />}
      {link && <LinkDialog {...link} onClose={() => { setLink(null); }} />}
    </>
  );
}
