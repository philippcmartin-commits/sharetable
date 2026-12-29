import { useState } from 'react';
import { VIEW_LINK, t } from '@toastable/shared';
import type { BaseDescription, Id, LinkedInterface, TableDescription, TableLinkPreview, TableLinksAnswer } from '@toastable/shared';
import { ApiError } from '../../../api/ApiError.ts';
import { call } from '../../../api/call.ts';
import { Button } from '../../../parts/Button.tsx';
import { Dialog } from '../../../parts/Dialog.tsx';
import { FormError } from '../../../parts/FormError.tsx';
import { Failed, Loading } from '../../../parts/Loading.tsx';
import { TextField } from '../../../parts/TextField.tsx';
import { useLoad } from '../../../parts/useLoad.ts';
import { useSubmit } from '../../../parts/useSubmit.ts';
import { Go } from '../../../shell/Go.tsx';
import { useInterfaces } from '../../../state/interfaces.ts';
import { signedInAs } from '../../../state/session.ts';
import { askPage } from '../../askPage.ts';
import { AddressDialog } from '../links/AddressDialog.tsx';
import { EndFields, endFrom, isPasswordTooShort, passwordHint } from '../links/LimitDialogs.tsx';
import type { End } from '../links/LimitDialogs.tsx';
import { suggestedDay } from '../links/linkWords.ts';
import { RightsChoice } from '../links/RightsChoice.tsx';
import { WhatTheyGet } from '../links/WhatTheyGet.tsx';
import { beginWith, bodyOf } from './draft.ts';
import type { TableDraft } from './draft.ts';
import { TableChoice } from './TableChoice.tsx';
import links from '../links/Links.module.css';
import styles from './Tables.module.css';

interface Props { base: BaseDescription; /** null: all tables of the base are there to choose from. */ table: TableDescription | null; onClose: () => void }
/** "Share by link" of a table or a base: an interface, its pages and a link to it in one step (decision 034). */
export default function ShareTables({ base, table, onClose }: Props) {
  const loaded = useLoad(base.id, () => call('listTableLinks', { params: { baseId: base.id } }));
  // What somebody has chosen stays while the list is fetched again.
  const [first, setFirst] = useState<TableLinksAnswer | null>(null);
  if (loaded.data && !first) setFirst(loaded.data);
  if (first) return <Sharing base={base} table={table} now={loaded.data ?? first} onClose={onClose} />;
  return <Dialog title={titleOf(base, table)} onClose={onClose} actions={<Button onClick={onClose}>{t('Cancel')}</Button>}>{loaded.state === 'failed' ? <Failed error={loaded.error} onRetry={loaded.reload} /> : <Loading />}</Dialog>;
}
const titleOf = (base: BaseDescription, table: TableDescription | null): string => t('Share “{name}” by link', { name: table?.name ?? base.name });

function Sharing({ base, table, now: { interfaces, ruledFields, isAllowed, mayAllowChanges, reach }, onClose }: Props & { now: TableLinksAnswer }) {
  const place = { baseId: base.id };
  const [name, setName] = useState(table?.name ?? base.name);
  const [drafts, setDrafts] = useState(() => beginWith(base, table?.id ?? null, ruledFields));
  const [wanted, setRights] = useState({ mayChange: false, mayCreate: false, mayDelete: false });
  const [end, setEnd] = useState<End>(() => ({ day: suggestedDay(), isNever: false }));
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState<TableLinkPreview | null>(null);
  const [hasChanged, setChanged] = useState(false);
  const [knowsRules, setKnowsRules] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const rights = mayAllowChanges ? wanted : { mayChange: false, mayCreate: false, mayDelete: false };
  const body = bodyOf(name, drafts, rights);
  const expiresAt = endFrom(end);
  const chosen = drafts.filter(({ isChosen }) => isChosen);
  const isWhole = isAllowed && body !== null && chosen.length <= VIEW_LINK.tables && expiresAt !== undefined && (password === '' || !isPasswordTooShort(password));
  const fetchShown = async (): Promise<void> => { if (!body) return; setShown(await call('previewTableLink', { params: place, body })); setKnowsRules(false); };
  const look = useSubmit(async () => { if (isWhole) { setChanged(false); await fetchShown(); } });
  const make = useSubmit(async () => {
    if (!body || !shown || expiresAt === undefined) return;
    try {
      setSecret((await call('createTableLink', { params: place, body: { ...body, version: shown.version, password: password || null, expiresAt, despiteRules: knowsRules } })).secret);
    } catch (error) {
      // Nothing was made. Somebody changed a table or a view, so it is shown once more as it is now.
      if (!(error instanceof ApiError) || error.code !== 'conflict' || error.path.at(-1) !== 'version') throw error;
      await fetchShown();
      setChanged(true);
    }
  });
  if (secret !== null) {
    return (
      <AddressDialog secret={secret} hasPassword={password !== ''} reach={reach} onClose={onClose}>
        <p>{t('You find “{name}” under “Interfaces”. There, behind “Share”, you see the link, change it or switch it off.', { name: name.trim() })}</p>
      </AddressDialog>
    );
  }
  if (shown) {
    const hasRules = shown.tables.some(({ hasOtherRules }) => hasOtherRules);
    return (
      <Dialog size="l" title={t('This is what the link gives out')} onClose={onClose}
        actions={<><Button onClick={() => { setShown(null); }}>{t('Back')}</Button><Button look="main" busy={make.busy} disabled={hasRules && !knowsRules} onClick={make.submit}>{t('Create link')}</Button></>}>
        {hasChanged && <p role="status" className={links['notice']}>{t('Something has changed since you looked at it. This is how it is now.')}</p>}
        <WhatTheyGet tables={shown.tables} />
        <p className={links['soft']}>{t('Tables and fields that are added later are not shared by that.')}</p>
        {hasRules && <label className={links['check']}><input type="checkbox" checked={knowsRules} onChange={({ target }) => { setKnowsRules(target.checked); }} />
          <span>{t('I know that rules for certain people, groups or roles don\'t count here: strangers see all records that the pages show.')}</span></label>}
        <FormError>{make.error}</FormError>
      </Dialog>
    );
  }
  const about = interfaces.filter(({ tableIds }) => (table ? tableIds.includes(table.id) : tableIds.length > 0));
  const put = (next: TableDraft): void => { setDrafts((all) => all.map((one) => (one.tableId === next.tableId ? next : one))); };
  /** What the server says about one of the chosen tables stands beside it. */
  const errorOf = (tableId: Id<'table'>): string | null => (look.path[0] === 'tables' && chosen[Number(look.path[1])]?.tableId === tableId ? look.errorAt('tables') : null);
  return (
    <Dialog size="l" title={titleOf(base, table)} onClose={onClose} onSubmit={look.submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={look.busy} disabled={!isWhole}>{t('Look at what it gives out')}</Button></>}>
      <p>{t('Everybody with the link can open this without an account. Toastable makes an interface with one page for each table, and a link to it.')}</p>
      {!isAllowed && <LinksOff />}
      {isAllowed && reach === null && <p className={links['notice']}>{t('At the moment a link works only on this computer, because nobody can come in from others.')}</p>}
      {about.length > 0 && <Before baseId={base.id} all={about} onClose={onClose} />}
      <TextField label={t('Name')} value={name} required maxLength={255} autoComplete="off" hint={t('Everybody with the link sees it.')} onChange={setName} />
      <fieldset className={styles['tables']}>
        <legend>{table ? t('What they see') : t('Tables')}</legend>
        {drafts.map((draft) => {
          const own = base.tables.find(({ id }) => id === draft.tableId);
          return own && <TableChoice key={own.id} table={own} draft={draft} ruled={ruledFields} isAlone={table !== null} error={errorOf(own.id)} onChange={put} />;
        })}
        {chosen.length > VIEW_LINK.tables && <p className={links['notice']}>{t('At most {count} tables at once.', { count: VIEW_LINK.tables })}</p>}
        <p className={links['soft']}>{t('Tables and fields that are added later are not shared by that.')}</p>
      </fieldset>
      <RightsChoice rights={rights} isAllowed={mayAllowChanges} onChange={setRights} />
      <EndFields end={end} error={null} onChange={setEnd} />
      <TextField label={t('Password, if you want one')} autoComplete="off" spellCheck={false} maxLength={200} value={password} hint={passwordHint()} onChange={setPassword} />
      <FormError>{look.error}</FormError>
    </Dialog>
  );
}
/** So that nobody makes a second interface for the same tables without knowing of the first. */
function Before({ baseId, all, onClose }: { baseId: Id<'base'>; all: readonly LinkedInterface[]; onClose: () => void }) {
  const { data } = useInterfaces();
  return (
    <section className={styles['before']} aria-label={t('Shared already')}>
      <p>{t('There are interfaces with links that show something of this already. You can change those instead of making another one.')}</p>
      <ul>{all.map(({ id, name, isOpen }) => {
        const inside = data?.find((one) => one.id === id);
        return (
          <li key={id}><span>{isOpen ? t('“{name}”, a link is open', { name }) : t('“{name}”, its links are closed', { name })}</span>
            {inside && <Button aria-label={t('Links of {name}', { name })} onClick={() => { onClose(); askPage({ kind: 'share', baseId, inside }); }}>{t('Links')}</Button>}</li>
        );
      })}</ul>
    </section>
  );
}
function LinksOff() {
  return (
    <div role="note" className={links['notice']}>
      <p>{t('Links are switched off for this Toastable. Whoever manages its settings can allow them there, under “Interfaces by link”.')}</p>
      {signedInAs()?.canManageSettings === true && <p><Go to={{ page: 'admin', section: 'settings' }}>{t('Open the settings')}</Go></p>}
    </div>
  );
}
