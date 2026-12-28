import { t } from '@sharetable/shared';
import type { Id, TokenView, WorkspaceSummary } from '@sharetable/shared';
import { TokenTables } from './TokenTables.tsx';
import { withBase } from './tokenDraft.ts';
import type { TokenDraft } from './tokenDraft.ts';
import { CLOSED_BASE } from './tokenRights.ts';
import styles from './TokenForm.module.css';

/** Which bases, and for each whether with all tables or only with some. */
export function TokenBases({ token, draft, workspaces, isLoaded, onChange }: { token: TokenView | null; draft: TokenDraft; workspaces: readonly WorkspaceSummary[]; isLoaded: boolean; onChange: (draft: TokenDraft) => void }) {
  const groups = workspaces.map(({ id, name, bases }) => ({ id: String(id), name, bases: bases.filter((base) => !base.onlyInterfaces) })).filter(({ bases }) => bases.length > 0);
  const known = new Set(groups.flatMap(({ bases }) => bases.map((base) => base.id)));
  const lost = isLoaded ? [...draft.bases.keys()].filter((id) => !known.has(id)) : [];
  if (lost.length > 0) groups.push({ id: 'lost', name: t('No longer open to you'), bases: lost.map((id) => ({ id, name: CLOSED_BASE })) });
  return (
    <fieldset className={styles['bases']}>
      <legend>{t('Bases')}</legend>
      {groups.map((group) => (
        <fieldset key={group.id} className={styles['workspace']}>
          <legend>{group.name}</legend>
          {group.bases.map((base) => <OneBase key={base.id} token={token} base={base} draft={draft} onChange={onChange} />)}
        </fieldset>
      ))}
      {isLoaded && groups.length === 0 && <p className={styles['note']}>{t('You have no base to make a token for.')}</p>}
    </fieldset>
  );
}

function OneBase({ token, base: { id, name }, draft, onChange }: { token: TokenView | null; base: { id: Id<'base'>; name: string }; draft: TokenDraft; onChange: (draft: TokenDraft) => void }) {
  const choice = draft.bases.get(id);
  const some = choice === undefined || choice === 'all' ? null : choice;
  return (
    <div className={styles['base']}>
      <label className={styles['check']}>
        <input type="checkbox" checked={choice !== undefined} onChange={(event) => { onChange(withBase(draft, id, event.target.checked ? 'all' : null)); }} />
        <span>{name}</span>
      </label>
      {choice !== undefined && (
        <div className={styles['inside']}>
          <div role="radiogroup" aria-label={t('Tables of {name}', { name })} className={styles['which']}>
            <label className={styles['check']}><input type="radio" name={`tables-${id}`} checked={!some} onChange={() => { onChange(withBase(draft, id, 'all')); }} /><span>{t('All tables, also new ones')}</span></label>
            <label className={styles['check']}><input type="radio" name={`tables-${id}`} checked={some !== null} onChange={() => { onChange(withBase(draft, id, new Map())); }} /><span>{t('Only some tables')}</span></label>
          </div>
          {some && <TokenTables token={token} baseId={id} baseName={name} chosen={some} onChange={(next) => { onChange(withBase(draft, id, next)); }} />}
        </div>
      )}
    </div>
  );
}
