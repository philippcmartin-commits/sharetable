import { useState } from 'react';
import { t, tCount } from '@sharetable/shared';
import type { DraftStep } from '@sharetable/shared';
import { Button } from '../../parts/Button.tsx';
import { Icon } from '../../parts/Icon.tsx';
import { MailPreview, Receivers } from '../mail/MailPreview.tsx';
import { mailIn } from '../mail/mailOutput.ts';
import { Given } from '../readable/Given.tsx';
import { inputLines, outputLines } from '../readable/stepLines.ts';
import { branchName } from '../settings/problemWords.ts';
import { STEP_WORDS } from '../steps/stepWords.ts';
import { stepSummary } from '../steps/stepSummary.ts';
import { useLooking } from './looking.ts';
import { branchTaken, roundsOf, shownIn, statusAt } from './runTree.ts';
import { durationText, stepWords } from './runWords.ts';
import { Status } from './Status.tsx';
import styles from './RunSteps.module.css';

/** The steps as they stood in the automation when it ran, each with what happened. `prefix`: the place of this level in the run. */
export function RunSteps({ steps, prefix, label }: { steps: readonly DraftStep[]; prefix: string; label: string }) {
  const { tree } = useLooking();
  return (
    <ol aria-label={label} className={styles['steps']}>
      {shownIn(steps, tree).map((step) => <li key={step.id}><OneStep step={step} path={prefix + step.id} /><Inside step={step} path={prefix + step.id} /></li>)}
    </ol>
  );
}
function OneStep({ step, path }: { step: DraftStep; path: string }) {
  const { base, tree, names, scopeAt, numbers, isOpen, setOpen } = useLooking();
  const { name, icon } = STEP_WORDS[step.type];
  const ran = tree.at.get(path);
  const scope = scopeAt(step.id);
  const isAround = tree.only !== null && !ran && step.id !== tree.only;
  const words = isAround ? { ...stepWords(null, true), word: t('Not tested') } : stepWords(statusAt(path, tree), tree.isOver);
  const time = ran && ran.status !== 'skipped' ? durationText(ran) : null;
  const head = (
    <>
      <span className={styles['picture']}><Icon name={icon} /></span>
      <span className={styles['words']}><strong><b>{numbers.get(step.id)}</b> {step.description || name}</strong><span>{[step.description ? name : null, stepSummary(step, base, scope)].filter(Boolean).join(' ')}</span></span>
      <span className={styles['how']}><Status words={words} />{time && <small>{time}</small>}</span>
    </>
  );
  if (!ran || ran.status === 'skipped') return <div className={styles['quiet']}><div className={styles['head']}>{head}</div></div>;
  const mail = step.type === 'sendEmail' ? mailIn(ran.output) : null;
  const isHalf = ran.status === 'interrupted' && step.type === 'runScript';
  return (
    <details className={styles['card']} data-status={ran.status} open={isOpen(path)} onToggle={(event) => { setOpen(path, event.currentTarget.open); }}>
      <summary data-step={path} className={styles['head']}>{head}</summary>
      {isOpen(path) && (
        <div className={styles['details']}>
          {ran.error && <p className={styles['error']}>{ran.error}{isHalf && ` ${t('Part of the script may have happened.')}`}</p>}
          {ran.input != null && !mail && <Given title={t('What went in')} value={ran.input} lines={inputLines(step, ran.input, scope, names)} base={base} />}
          {ran.mails && <Receivers mails={ran.mails} />}
          {mail && <MailPreview mail={mail} />}
          {ran.output != null && !mail && <Given title={t('What came out')} value={ran.output} lines={outputLines(step, ran.output, scope, names)} base={base} />}
          {ran.console && <Given title={t('What the script wrote')} value={ran.console} lines={[]} base={base} />}
          {ran.input == null && ran.output == null && !ran.console && !ran.error && <p>{t('There is nothing more to show.')}</p>}
        </div>
      )}
    </details>
  );
}
function Inside({ step, path }: { step: DraftStep; path: string }) {
  const { tree } = useLooking();
  // It wasn't reached, so nothing was decided and no list was looked at.
  if (tree.at.get(path)?.status === 'skipped') return null;
  if (step.type === 'repeat') return <Rounds step={step} path={path} />;
  if (step.type !== 'conditional' || (!tree.at.has(path) && tree.only === null)) return null;
  const taken = branchTaken(path, tree, step);
  return step.branches.map((branch, index) => {
    const name = branch.when === null && !branch.name ? t('Otherwise') : branchName(branch, index);
    if (index !== taken) return <p key={index} className={styles['left']}>{t('{name}: not this one', { name })}</p>;
    return (
      <div key={index} role="group" aria-label={name} className={styles['group']}>
        <p className={styles['label']}><Icon name="branch" size={12} />{name}</p>
        {branch.steps.length === 0 ? <p className={styles['note']}>{t('There are no steps in it.')}</p> : <RunSteps steps={branch.steps} prefix={`${path}/`} label={t('Steps in {name}', { name })} />}
      </div>
    );
  });
}

const MOST_ROUNDS = 100;
/** The entries of a repeating group as a list, and the steps of the one that is chosen. */
function Rounds({ step, path }: { step: Extract<DraftStep, { type: 'repeat' }>; path: string }) {
  const { base, tree, names, entryOf, showEntry } = useLooking();
  const [most, setMost] = useState(MOST_ROUNDS);
  const { rounds, rest } = roundsOf(path, tree, base, names);
  if (rounds.length === 0) {
    const why = step.steps.length === 0 ? t('There are no steps in it.') : rest > 0 ? t('It didn\'t get to any entry.') : t('The list was empty, so nothing was done.');
    return tree.at.has(path) ? <p className={styles['left']}>{why}</p> : null;
  }
  const chosen = rounds.find(({ index }) => index === entryOf(path)) ?? rounds[0];
  if (!chosen) return null;
  const at = rounds.indexOf(chosen);
  const entries = tCount(rounds.length, '{count} entry', '{count} entries');
  const shown = at < most ? rounds.slice(0, most) : [chosen, ...rounds.slice(0, most)];
  return (
    <div role="group" aria-label={t('Entries')} className={styles['group']}>
      <p className={styles['label']}><Icon name="repeat" size={12} />{rest > 0 && tree.only === null ? t('{entries}, and {rest} it didn\'t get to', { entries, rest }) : entries}</p>
      {rounds.length > 1 && (
        <ul className={styles['rounds']} aria-label={t('Choose an entry')}>
          {shown.map(({ index, status, name }) => (
            <li key={index}><button type="button" aria-pressed={index === chosen.index} onClick={() => { showEntry(path, index); }}>
              <span><b>{index + 1}</b> {name ?? t('Entry {number}', { number: index + 1 })}</span><Status words={stepWords(status, tree.isOver)} />
            </button></li>
          ))}
          {rounds.length > most && <li><Button look="quiet" onClick={() => { setMost(most + MOST_ROUNDS); }}>{t('Show more, {number} are left', { number: rounds.length - most })}</Button></li>}
        </ul>
      )}
      <RunSteps key={chosen.index} steps={step.steps} prefix={`${path}/${chosen.index}/`} label={[t('Steps for entry {number}', { number: chosen.index + 1 }), chosen.name].filter(Boolean).join(', ')} />
    </div>
  );
}
