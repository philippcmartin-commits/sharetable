import { t } from '@sharetable/shared';
import type { Id, PeopleAnswer, SecretSharing } from '@sharetable/shared';
import { grantPrincipalOptions } from '../../access/principals.ts';
import { call } from '../../api/call.ts';
import { ChoiceList } from '../../parts/ChoiceList.tsx';
import { Failed } from '../../parts/Loading.tsx';
import { useLoad } from '../../parts/useLoad.ts';
import type { SharingForm } from './sharingWords.ts';
import styles from './Secrets.module.css';

const KINDS: readonly SecretSharing['with'][] = ['maker', 'chosen', 'everybody'];
interface Props {
  baseId: Id<'base'>; /** null: the person who fills this in. */ maker: string | null; value: SharingForm; onChange: (value: SharingForm) => void;
  mayTurnTo: (kind: SecretSharing['with']) => boolean; /** Only these can be chosen. null: everybody that this person finds in the base. */ among: PeopleAnswer | null;
  /** Chosen already, also if they don't work in the base any more. */ before: PeopleAnswer | null; error: string | null;
}
/** Who may use a secret in scripts. Seeing its value is not among the answers. */
export function SharingChoice({ baseId, maker, value, onChange, mayTurnTo, among, before, error }: Props) {
  const words = {
    maker: maker === null ? t('Only me') : t('Only {name}', { name: maker }), chosen: t('People and groups that I choose'), everybody: t('Everybody who may write scripts in this base'),
  };
  return (
    <fieldset className={styles['sharing']}>
      <legend>{t('Who may use it in scripts')}</legend>
      {KINDS.filter(mayTurnTo).map((kind) => (
        <div key={kind}>
          <label><input type="radio" name="sharing" checked={value.kind === kind} onChange={() => { onChange({ ...value, kind }); }} /><span>{words[kind]}</span></label>
          {kind === 'chosen' && value.kind === kind && <People baseId={baseId} ids={value.ids} among={among} before={before} onChange={(ids) => { onChange({ kind, ids }); }} />}
        </div>
      ))}
      {error && <p className={styles['wrong']} role="alert">{error}</p>}
      <p className={styles['note']}>{t('Nobody can see its value, but whoever may use it could write a script that sends it somewhere. It only helps people with the right "Scripts".')}</p>
    </fieldset>
  );
}
function People({ baseId, ids, among, before, onChange }: Pick<Props, 'baseId' | 'among' | 'before'> & { ids: readonly string[]; onChange: (ids: string[]) => void }) {
  const loaded = useLoad(`people-for-secret-${baseId}`, () => (among ? Promise.resolve(among) : call('peopleInBase', { params: { baseId } })));
  const all = { users: [...loaded.data?.users ?? [], ...before?.users ?? []], groups: [...loaded.data?.groups ?? [], ...before?.groups ?? []] };
  const choices = [...new Map(grantPrincipalOptions(all))].map(([id, name]) => ({ id, name }));
  return (
    <div className={styles['people']}>
      <ChoiceList label={t('People and groups')} many chosen={ids} choices={choices} isLoading={loaded.state === 'loading'} onChange={onChange} />
      {loaded.state === 'failed' && <Failed error={loaded.error} onRetry={loaded.reload} />}
    </div>
  );
}
