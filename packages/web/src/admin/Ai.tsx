import { useState } from 'react';
import { t, tCount } from '@sharetable/shared';
import type { AiGroup, AiSettingsAnswer } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { FormError } from '../parts/FormError.tsx';
import { Failed, Loading } from '../parts/Loading.tsx';
import { Say } from '../parts/Say.tsx';
import { say } from '../parts/Toasts.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { useSubmit } from '../parts/useSubmit.ts';
import { AiConnect } from './AiConnect.tsx';
import { AiConnections } from './AiConnections.tsx';
import { groupNote, othersChanged, shownSwitches, switchChanges } from './aiForm.ts';
import type { AiDrafts, AiSwitches } from './aiForm.ts';
import { AI_GROUP_TEXTS } from './aiTexts.ts';
import { Instructions } from './Instructions.tsx';
import styles from './Ai.module.css';

/** Whether programs with an AI may connect, what they may do, and who did. */
export function Ai() {
  const loaded = useLoad<AiSettingsAnswer>('admin-ai', () => call('readAiSettings'));
  if (loaded.state === 'loading') return <Loading what={t('Loading the settings for AI')} />;
  if (loaded.state === 'failed') return <Failed error={loaded.error} onRetry={loaded.reload} />;
  return <Loaded first={loaded.data} />;
}

function Loaded({ first }: { first: AiSettingsAnswer }) {
  const [now, setNow] = useState(first);
  return (
    <section className={styles['section']} aria-label={t('AI')}>
      <h2>{t('AI')}</h2>
      <Switches now={now} onSaved={setNow} />
      <section className={styles['group']} aria-label={t('Instructions')}>
        <h3>{t('Instructions')}</h3>
        <p className={styles['small']}>{t('Every AI gets them when it connects, for example how your team names things. Don’t write secrets here: everybody with a token can read them.')}</p>
        <Instructions now={{ text: now.instructions, revision: now.revision }}
          load={async () => { const newest = await call('readAiSettings'); setNow(newest); return { text: newest.instructions, revision: newest.revision }; }}
          save={async (instructions, ifRevision) => { setNow(await call('updateAiSettings', { body: { instructions, ifRevision } })); }} />
      </section>
      <AiConnect isOn={now.isOn} />
      <AiConnections />
    </section>
  );
}

function Switches({ now, onSaved }: { now: AiSettingsAnswer; onSaved: (answer: AiSettingsAnswer) => void }) {
  const [drafts, setDrafts] = useState<AiDrafts>({});
  const shown = shownSwitches(now, drafts);
  const changes = switchChanges(now, drafts);
  const { busy, submit, error } = useSubmit(async () => {
    if (!changes) return;
    const answer = await call('updateAiSettings', { body: changes });
    onSaved(answer);
    // What was moved while this was on its way isn't saved yet.
    setDrafts((latest) => Object.fromEntries(Object.entries(latest).filter(([name, on]) => drafts[name as keyof AiSwitches] !== on)));
    say(othersChanged(now, drafts, answer) ? t('Saved. Somebody else changed something here too. You see now how everything stands.') : t('Saved.'));
  });
  const move = (name: keyof AiSwitches, on: boolean): void => { setDrafts((before) => ({ ...before, [name]: on })); };
  return (
    <form className={styles['form']} noValidate onSubmit={(event) => { event.preventDefault(); submit(); }}>
      <label className={styles['choice']}>
        <input type="checkbox" checked={shown.isOn} onChange={({ target }) => { move('isOn', target.checked); }} />
        <span>
          <span className={styles['title']}>{t('Programs with an AI may connect')}</span>
          <span className={styles['small']}>{t('They use the API token of a person and can never do more than this person. What an AI reads goes to the company that runs it.')}</span>
        </span>
      </label>
      <fieldset className={styles['groups']}>
        <legend>{t('What they may do')}</legend>
        {(Object.keys(AI_GROUP_TEXTS) as AiGroup[]).map((group) => (
          <Group key={group} group={group} shown={shown} tools={now.tools.filter((tool) => tool.group === group).map(({ name }) => name)} onMove={(on) => { move(group, on); }} />
        ))}
      </fieldset>
      <FormError>{error}</FormError>
      <div className={styles['actions']}>
        <Button look="main" type="submit" busy={busy} disabled={!changes}>{t('Save')}</Button>
        <p role="status" className={styles['small']}>{changes ? t('Not saved yet.') : now.isOn ? t('On. Programs with a token can connect.') : t('Off. Nobody can connect.')}</p>
      </div>
    </form>
  );
}
function Group({ group, shown, tools, onMove }: { group: AiGroup; shown: AiSwitches; tools: readonly string[]; onMove: (on: boolean) => void }) {
  const { label, text } = AI_GROUP_TEXTS[group];
  const note = groupNote(group, shown);
  return (
    <div className={styles['choice']}>
      <label>
        <input type="checkbox" checked={shown[group]} disabled={group === 'scripts' && !shown.automations} onChange={({ target }) => { onMove(target.checked); }} />
        <span>
          <span className={styles['title']}>{label}</span>
          <span className={styles['small']}>{text}</span>
          {note !== null && <span className={styles['note']}>{note}</span>}
        </span>
      </label>
      {tools.length === 0 ? <p className={styles['noTools']}>{t('No tools of its own. It opens scripts to those of “Automations”.')}</p> : <details>
        <summary>
          <Say text="{tools}<unseen> of “{group}”</unseen>" tools={tCount(tools.length, '{count} tool', '{count} tools')} group={label} unseen={(words) => <span className="unseen">{words}</span>} />
        </summary>
        <ul className={styles['tools']}>{tools.map((name) => <li key={name}><code>{name}</code></li>)}</ul>
      </details>}
    </div>
  );
}
