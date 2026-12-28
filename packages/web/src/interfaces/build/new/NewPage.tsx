import { useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, Id, InterfaceSummary, PageSummary } from '@sharetable/shared';
import { call } from '../../../api/call.ts';
import { Button } from '../../../parts/Button.tsx';
import { Dialog } from '../../../parts/Dialog.tsx';
import { FormError } from '../../../parts/FormError.tsx';
import { TextField } from '../../../parts/TextField.tsx';
import { useSubmit } from '../../../parts/useSubmit.ts';
import { loadInterfaces } from '../../../state/interfaces.ts';
import { currentPlace, goTo, interfacePlace } from '../../../state/place.ts';
import { NewPageFields } from './NewPageFields.tsx';
import { firstWish, pageFor } from './wish.ts';
import type { PageWish } from './wish.ts';

async function makePage(base: BaseDescription, interfaceId: Id<'interface'>, wish: PageWish, pages: readonly PageSummary[]): Promise<void> {
  const page = pageFor(wish, base, pages);
  if (!page) throw new Error(t('This table isn\'t there any more. Choose another one.'));
  const made = await call('createPage', { params: { baseId: base.id, interfaceId }, body: page });
  await loadInterfaces();
  goTo(interfacePlace(base.id, { interfaceId, pageId: made.id, isBuilding: true }));
}
export function NewPage({ base, inside, onClose }: { base: BaseDescription; inside: InterfaceSummary; onClose: () => void }) {
  const [wish, setWish] = useState(() => firstWish(base));
  const { busy, submit, error } = useSubmit(async () => { await makePage(base, inside.id, wish, inside.pages); onClose(); });
  return (
    <Dialog size="l" title={t('New page in {name}', { name: inside.name })} onClose={onClose} onSubmit={submit} actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit"
      busy={busy}>{t('Create')}</Button></>}>
      <NewPageFields base={base} wish={wish} taken={inside.pages.map(({ name }) => name)} onChange={setWish} />
      <FormError>{error}</FormError>
    </Dialog>
  );
}
/** A name, and at once the first page. Nothing is created before both are known. */
export function NewInterface({ base, onClose }: { base: BaseDescription; onClose: () => void }) {
  const [name, setName] = useState('');
  const [isNamed, setNamed] = useState(false);
  const [wish, setWish] = useState(() => { const place = currentPlace(); return firstWish(base, place.page === 'base' ? place.tableId : null); });
  /** If only the page fails, a second try doesn't make a second interface. */
  const made = useRef<Id<'interface'> | null>(null);
  const { busy, submit, error } = useSubmit(async () => {
    if (!name.trim()) return;
    if (!isNamed) { setNamed(true); return; }
    made.current ??= (await call('createInterface', { params: { baseId: base.id }, body: { name: name.trim() } })).id;
    await makePage(base, made.current, wish, []);
    onClose();
  });
  return (
    <Dialog key={isNamed ? 'page' : 'name'} size={isNamed ? 'l' : 'm'} title={isNamed ? t('First page of {name}', { name: name.trim() }) : t('New interface')} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={isNamed && !made.current ? () => { setNamed(false); } : onClose}>{isNamed && !made.current ? t('Back') : t('Cancel')}</Button><Button look="main" type="submit"
        busy={busy} disabled={!name.trim()}>{isNamed ? t('Create') : t('Next')}</Button></>}>
      {isNamed ? <NewPageFields base={base} wish={wish} taken={[]} onChange={setWish} />
        : <>
          <p>{t('Pages made of your tables, for people who don\'t need all of it. You decide which fields they see and what they can change.')}</p>
          <TextField label={t('Name')} value={name} onChange={setName} required autoFocus maxLength={255} autoComplete="off" hint={t('For example what the people do there: Orders, Team, Bookings.')} />
        </>}
      <FormError>{error}</FormError>
    </Dialog>
  );
}
