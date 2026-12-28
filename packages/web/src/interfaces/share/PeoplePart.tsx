import { useRef } from 'react';
import type { ReactNode } from 'react';
import { t } from '@sharetable/shared';
import type { Id, InterfaceSummary } from '@sharetable/shared';
import { Invites } from '../../admin/Invites.tsx';
import { LinkDialog } from '../../admin/LinkDialog.tsx';
import type { MadeLink } from '../../admin/LinkDialog.tsx';
import { call } from '../../api/call.ts';
import { Button } from '../../parts/Button.tsx';
import { COPY_BY_HAND, copyText } from '../../parts/copyText.ts';
import { Failed, Loading } from '../../parts/Loading.tsx';
import { TextField } from '../../parts/TextField.tsx';
import { say } from '../../parts/Toasts.tsx';
import { useLoad } from '../../parts/useLoad.ts';
import { interfacePlace, pathOf } from '../../state/place.ts';
import { Give } from './Give.tsx';
import { hasPublished } from './roles.ts';
import styles from './Share.module.css';
import { Who } from './Who.tsx';

/** People who have an interface, or are to get it. `onBeside`: a window over the one that this stands in, null for none. */
export function PeoplePart({ inside, baseId, onBeside }: { inside: InterfaceSummary; baseId: Id<'base'>; onBeside: (window: ReactNode) => void }) {
  const loaded = useLoad(inside.id, async () => {
    const params = { baseId, interfaceId: inside.id };
    const [sharing, { roles }, people, base] = await Promise.all([call('readSharing', { params }), call('listRoles'), call('peopleInBase', { params }), call('readBase', { params })]);
    return { sharing, roles, people, base };
  });
  if (loaded.state === 'failed') return <Failed error={loaded.error} onRetry={loaded.reload} />;
  if (!loaded.data) return <Loading />;
  const { sharing, roles, people, base } = loaded.data;
  const both = { inside, sharing, people, roles, onChanged: loaded.reload, onBeside };
  const showLink = (link: MadeLink): void => { onBeside(<LinkDialog {...link} onClose={() => { onBeside(null); }} />); loaded.reload(); };
  return (
    <>
      {!hasPublished(inside) && <p className={styles['warn']}>{t('No page of it is published yet, so there is nothing to see for anybody else.')}</p>}
      <Give {...both} base={base} />
      {sharing.inviting && sharing.inviting.invites.length > 0 && (
        <Invites invites={sharing.inviting.invites} groups={people.groups} roles={roles} canMail={sharing.inviting.canMail} onChanged={loaded.reload} onBeside={onBeside} onMade={showLink} />
      )}
      <Who {...both} />
      <Address to={`${location.origin}${pathOf(interfacePlace(baseId, { interfaceId: inside.id }))}`} />
    </>
  );
}
function Address({ to }: { to: string }) {
  const link = useRef<HTMLInputElement>(null);
  const copy = async (): Promise<void> => { const isCopied = await copyText(to, link.current); say(isCopied ? t('The link is copied.') : COPY_BY_HAND); };
  return (
    <div>
      <div className={styles['link']}>
        <TextField ref={link} label={t('Address')} value={to} readOnly onChange={() => {}} />
        <Button icon="link" onClick={() => { void copy(); }}>{t('Copy link')}</Button>
      </div>
      <p className={styles['note']}>{t('It opens only for people who have a role.')}</p>
    </div>
  );
}
