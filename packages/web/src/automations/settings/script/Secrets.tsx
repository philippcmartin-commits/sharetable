import { useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import { call } from '../../../api/call.ts';
import { Button, IconButton } from '../../../parts/Button.tsx';
import { ChoiceList } from '../../../parts/ChoiceList.tsx';
import { Failed } from '../../../parts/Loading.tsx';
import { Say } from '../../../parts/Say.tsx';
import { tell } from '../../../parts/Toasts.tsx';
import { Setting } from '../../../structure/settings/Setting.tsx';
import type { ScriptStep } from '../../draft/scripts.ts';
import { problemsAt, useEditing, useStepChange } from '../../editing.ts';
import { readAutomation } from '../../list/automationActions.ts';
import { SecretDialog } from '../../secrets/SecretDialog.tsx';
import { SecretsDialog } from '../../secrets/SecretsDialog.tsx';
import { useSecrets } from '../../secrets/useSecrets.ts';
import { focusAfterRemoving } from './rows.ts';
import settings from '../Settings.module.css';
import styles from './Script.module.css';

const MOST = 50;
/** Which secrets the script gets, of those that this person may use. The step has only their names. */
export function Secrets({ step }: { step: ScriptStep }) {
  const section = useRef<HTMLElement>(null);
  const { base, open: automation, state } = useEditing();
  const change = useStepChange(step);
  const loaded = useSecrets(base.id);
  const [open, setOpen] = useState<'new' | 'all' | null>(null);
  const chosen = step.secretNames ?? [];
  const usable = loaded.data?.filter(({ mayUse }) => mayUse);
  const known = usable?.map(({ name }) => name);
  const left = known?.filter((name) => !chosen.includes(name)) ?? [];
  const add = (name: string): void => { if (!chosen.includes(name)) change({ secretNames: [...chosen, name] }, `add-${Date.now()}`); };
  /** What the server says about the draft that it has. A name that was added just now is allowed when it is saved. */
  const isMissing = (index: number): boolean => problemsAt(state, step.id).some(({ path }) => path[0] === 'secretNames' && path[1] === index);
  const allow = async (name: string): Promise<void> => {
    const secret = usable?.find((one) => one.name === name);
    if (!secret || !await automation.flush()) return;
    const { id, revision } = automation.state.get().view;
    await call('allowSecret', { params: { baseId: base.id, secretId: secret.id }, body: { automations: [{ id, revision }] } });
    automation.update(await readAutomation(base.id, id));
    loaded.reload();
  };
  const isFull = chosen.length >= MOST;
  return (
    <section ref={section} className={settings['section']} aria-label={t('Secrets')}>
      <h3>{t('Secrets')}</h3>
      <p className={settings['note']}>{chosen[0] ? <Say text="In the script: {code}" code={<code className={styles['inline']}>input.secret({JSON.stringify(chosen[0])})</code>} />
        : t('Passwords and keys for other programs. The script gets only those chosen here, and their values stand nowhere in the automation.')}</p>
      {chosen.map((name, index) => {
        const isGone = known !== undefined && !known.includes(name);
        const isWaiting = known !== undefined && !isGone && state.saving === 'saved' && isMissing(index);
        const shown = <span className={styles['code-name']}>{name}</span>;
        return (
          <div key={name} className={isGone || isWaiting ? settings['trouble'] : styles['secret']}>
            <p>{isGone ? <Say text="{name} is not there, or it is not shared with you. Remove it here, or make one under this name." name={shown} />
              : isWaiting ? <Say text="{name} is there, but nobody has allowed this script to use it. Look at the code, then allow it." name={shown} /> : shown}</p>
            {isWaiting && <Button aria-label={t('Allow this script to use {name}', { name })} onClick={() => { tell(allow(name)); }}>{t('Allow')}</Button>}
            <IconButton icon="cross" label={t('Take the secret {name} away from this step', { name })} data-remove=""
              onClick={() => { change({ secretNames: chosen.toSpliced(index, 1) }, `remove-${Date.now()}`); focusAfterRemoving(section, index); }} />
          </div>
        );
      })}
      {loaded.state === 'failed' && <Failed error={loaded.error} onRetry={loaded.reload} />}
      {left.length > 0 && !isFull && <Setting plain label={t('Another secret')}><ChoiceList label={t('Another secret')} many={false} chosen={[]} choices={left.map((name) => ({ id: name, name }))}
        onChange={([name]) => { if (name) add(name); }} /></Setting>}
      <div className={settings['line']}>
        {loaded.data && !isFull && <Button look="quiet" icon="plus" data-add="" onClick={() => { setOpen('new'); }}>{t('New secret')}</Button>}
        <Button look="quiet" icon="lock" onClick={() => { setOpen('all'); }}>{t('All secrets of this base')}</Button>
      </div>
      {open === 'new' && loaded.data && <SecretDialog baseId={base.id} secret={null} taken={loaded.data.map(({ name }) => name)} onSaved={(name) => { add(name); loaded.reload(); }} onClose={() => { setOpen(null); }} />}
      {open === 'all' && <SecretsDialog base={base} onClose={() => { setOpen(null); }} />}
    </section>
  );
}
