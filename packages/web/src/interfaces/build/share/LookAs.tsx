import { useState } from 'react';
import { locale, t } from '@sharetable/shared';
import type { BaseDescription, Id, InterfaceSummary } from '@sharetable/shared';
import { call } from '../../../api/call.ts';
import { Button } from '../../../parts/Button.tsx';
import { Dialog } from '../../../parts/Dialog.tsx';
import { FormError } from '../../../parts/FormError.tsx';
import { Failed, Loading } from '../../../parts/Loading.tsx';
import { Select } from '../../../parts/Select.tsx';
import { useLoad } from '../../../parts/useLoad.ts';
import { useSubmit } from '../../../parts/useSubmit.ts';
import { currentPlace, interfacePlace } from '../../../state/place.ts';
import { startViewAs } from '../../../state/viewAs.ts';
import { Setting } from '../../../structure/settings/Setting.tsx';
import { may } from '../../../structure/rights.ts';

/** The published pages with the eyes of one person. The same as for tables, but it begins at the page that is open. */
export function LookAs({ base, inside, onClose }: { base: BaseDescription; inside: InterfaceSummary; onClose: () => void }) {
  const isAllowed = may(base, 'access.manage');
  const people = useLoad(`${base.id} ${String(isAllowed)}`, async () => (isAllowed ? (await call('peopleInBase', { params: { baseId: base.id } })).users.toSorted((a,
    b) => a.name.localeCompare(b.name, locale())) : []));
  const [userId, setUserId] = useState('');
  const { busy, submit, error } = useSubmit(async () => {
    const place = currentPlace();
    const open = place.page === 'interface' ? inside.pages.find(({ id, building }) => id === place.pageId && building?.isPublished !== false) : undefined;
    await startViewAs(base.id, userId as Id<'user'>, interfacePlace(base.id, { interfaceId: inside.id, pageId: open?.id ?? null }));
  });
  return (
    <Dialog title={t('Look at {name} as somebody', { name: inside.name })} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{isAllowed ? t('Cancel') : t('Close')}</Button>{isAllowed && <Button look="main" type="submit" busy={busy} disabled={userId === ''}>{t('Look at it')}</Button>}</>}>
      {!isAllowed && <p>{t('Only people who manage the access of {base} can look at it as somebody else.', { base: base.name })}</p>}
      {isAllowed && people.state === 'failed' && <Failed error={people.error} onRetry={people.reload} />}
      {isAllowed && people.state === 'loading' && <Loading />}
      {isAllowed && people.data && (
        <>
          <Setting label={t('Person')}><Select<string> label={t('Person')} value={userId} options={[['', t('Choose a person')], ...people.data.map(({ id, name }) => [id,
            name] as const)]} onChange={setUserId} /></Setting>
          <p>{t('You see the published pages exactly as they do, and can\'t change anything. A line at the top brings you back.')}</p>
        </>
      )}
      <FormError>{error}</FormError>
    </Dialog>
  );
}
