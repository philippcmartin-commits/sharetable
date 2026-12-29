import { useState } from 'react';
import { t } from '@toastable/shared';
import type { Id, PageSummary, ViewLinkPreview, ViewLinkSummary } from '@toastable/shared';
import { ApiError } from '../../../api/ApiError.ts';
import { call } from '../../../api/call.ts';
import { Button } from '../../../parts/Button.tsx';
import { Dialog } from '../../../parts/Dialog.tsx';
import { FormError } from '../../../parts/FormError.tsx';
import { TextField } from '../../../parts/TextField.tsx';
import { useSubmit } from '../../../parts/useSubmit.ts';
import { EndFields, LeftOut, endFrom, isPasswordTooShort, passwordHint } from './LimitDialogs.tsx';
import type { End } from './LimitDialogs.tsx';
import { changesText, suggestedDay } from './linkWords.ts';
import { AsStranger } from './AsStranger.tsx';
import { RightsChoice } from './RightsChoice.tsx';
import type { LinkRights } from './RightsChoice.tsx';
import { PageChoice } from './PageChoice.tsx';
import type { ChosenPages } from './PageChoice.tsx';
import styles from './Links.module.css';

/** A new link, other pages for one that exists, or one that is switched on again. */
export type Making = { kind: 'new' } | { kind: 'pages' | 'change' | 'on'; link: ViewLinkSummary };
interface Props {
  baseId: Id<'base'>; interfaceId: Id<'interface'>; /** Those that a link can have now. */ pages: readonly PageSummary[]; making: Making; /** Links may let people change something, in this installation. */ mayAllowChanges: boolean;
  /** With the secret of a new link. */ onMade: (made: { secret: string; hasPassword: boolean } | null) => void; onClose: () => void;
}
const TITLES: Record<Making['kind'], string> = { new: t('New link'), pages: t('Pages of the link'), change: t('Let people change something'), on: t('Switch the link on') };
const YES: Record<Making['kind'], string> = { new: t('Create link'), pages: t('Show these pages'), change: t('Allow it'), on: t('Switch on') };

/** First what the link is to be, then the pages as a stranger sees them. Nobody gets past the second step without having had them on the screen. */
export function MakeLink({ baseId, interfaceId, pages, making, mayAllowChanges, onMade, onClose }: Props) {
  const place = { baseId, interfaceId };
  const [name, setName] = useState('');
  const [end, setEnd] = useState<End>(() => ({ day: suggestedDay(), isNever: false }));
  const [password, setPassword] = useState('');
  const [chosen, setChosen] = useState<ChosenPages>(() => new Map(making.kind === 'new' ? pages.filter(({ type }) => type !== 'extension').map(({ id }) => [id, false])
    : making.link.pages.filter(({ pageId, isLeftOut }) => pages.some(({ id }) => id === pageId) && (making.kind !== 'on' || !isLeftOut)).map(({ pageId, extension }) => [pageId, extension])));
  const [wanted, setRights] = useState<LinkRights>(() => (making.kind === 'new' ? { mayChange: false, mayDelete: false } : { mayChange: making.kind === 'change' || making.link.mayChange, mayDelete: making.link.mayDelete }));
  const rights = mayAllowChanges ? wanted : { mayChange: false, mayDelete: false };
  const [shown, setShown] = useState<ViewLinkPreview | null>(null);
  const [hasChanged, setChanged] = useState(false);
  const [knowsRules, setKnowsRules] = useState(false);
  // In the order of the interface.
  const linked = pages.filter(({ id }) => chosen.has(id)).map(({ id, type }) => ({ pageId: id, extension: type === 'extension' && chosen.get(id) === true }));
  const expiresAt = endFrom(end);
  const isWhole = linked.length > 0 && pages.every(({ id, type }) => !chosen.has(id) || type !== 'extension' || chosen.get(id) === true)
    && (making.kind !== 'new' || (name.trim() !== '' && expiresAt !== undefined && (password === '' || !isPasswordTooShort(password))));
  const fetchShown = async (): Promise<void> => { setShown(await call('previewViewLink', { params: place, body: { pages: linked, ...rights } })); setKnowsRules(false); };
  const look = useSubmit(async () => { if (isWhole) { setChanged(false); await fetchShown(); } });
  /** Something can have changed since the pages came on the screen. Then they come once more, and nothing has been made. */
  const make = useSubmit(async () => {
    try { await send(); } catch (error) {
      if (!(error instanceof ApiError) || error.code !== 'conflict' || error.path.at(-1) !== 'version') throw error;
      await fetchShown();
      setChanged(true);
    }
  });
  const send = async (): Promise<void> => {
    const seen = linked.map((page) => ({ ...page, version: shown?.versions.find(({ pageId }) => pageId === page.pageId)?.version ?? '' }));
    if (making.kind === 'new') {
      if (expiresAt === undefined) return;
      const { secret } = await call('createViewLink', { params: place, body: { name: name.trim(), pages: seen, ...rights, password: password || null, expiresAt, despiteRules: knowsRules } });
      onMade({ secret, hasPassword: password !== '' });
      return;
    }
    await call('updateViewLink', { params: { ...place, viewLinkId: making.link.id }, body: { ...(making.kind === 'on' ? { isOn: true } : { pages: seen, ...rights }), despiteRules: knowsRules } });
    onMade(null);
  };
  if (shown) {
    const hasRules = shown.tables.some(({ hasOtherRules }) => hasOtherRules);
    // Without `onSubmit`: the page inside has fields of its own, and Enter in one of them mustn't publish anything.
    return (
      <Dialog size="xl" title={t('This is what strangers will see')} onClose={onClose}
        actions={<><Button onClick={() => { setShown(null); }}>{t('Back')}</Button><Button look="main" busy={make.busy} disabled={hasRules && !knowsRules} onClick={make.submit}>{YES[making.kind]}</Button></>}>
        {hasChanged && <p role="status" className={styles['notice']}>{t('A page has changed since you looked at it. This is how it is now.')}</p>}
        <AsStranger key={shown.secret} shown={shown} />
        {making.kind === 'on' && <LeftOut link={making.link} />}
        {rights.mayChange && shown.tables.every(({ changes }) => changesText(changes).length === 0) && <p className={styles['notice']}>
          {t('Nothing can be changed on these pages yet, so people can only look. Whoever builds the page allows it there, for each field. Then look at the pages here once more.')}</p>}
        {making.kind === 'on' && making.link.mayChange && !mayAllowChanges && <p className={styles['notice']}>{t('With this link people can change something as soon as that is allowed for this Toastable again.')}</p>}
        {hasRules && <label className={styles['check']}><input type="checkbox" checked={knowsRules} onChange={({ target }) => { setKnowsRules(target.checked); }} />
          <span>{t('I know that rules for certain people, groups or roles don\'t count here: strangers see all records that the pages show.')}</span></label>}
        <FormError>{make.error}</FormError>
      </Dialog>
    );
  }
  return (
    <Dialog size="l" title={TITLES[making.kind]} onClose={onClose} onSubmit={look.submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={look.busy} disabled={!isWhole}>{t('Look at it as a stranger')}</Button></>}>
      {making.kind === 'new' && <TextField label={t('Name')} value={name} required maxLength={255} autoComplete="off" hint={t('Only you and others who manage links see it, for example whom you gave the link.')} onChange={setName} />}
      {making.kind === 'on' && <>{chosen.size > 0 && <p>{t('It shows these pages. Have a look at them first.')}</p>}<LeftOut link={making.link} /></>}
      <PageChoice pages={making.kind === 'on' ? pages.filter(({ id }) => chosen.has(id)) : pages} chosen={chosen} isFixed={making.kind === 'on'} onChange={setChosen} />
      {making.kind !== 'on' && <RightsChoice rights={rights} isAllowed={mayAllowChanges} onChange={setRights} />}
      {making.kind === 'new' && (
        <>
          <EndFields end={end} error={null} onChange={setEnd} />
          <TextField label={t('Password, if you want one')} autoComplete="off" spellCheck={false} maxLength={200} value={password} hint={passwordHint()} onChange={setPassword} />
        </>
      )}
      <FormError>{look.error}</FormError>
    </Dialog>
  );
}
