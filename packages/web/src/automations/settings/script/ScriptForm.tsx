import { t } from '@sharetable/shared';
import { may } from '../../../structure/rights.ts';
import type { ScriptStep } from '../../draft/scripts.ts';
import { useEditing } from '../../editing.ts';
import { OpenScript } from '../../script/OpenScript.tsx';
import { Inputs } from './Inputs.tsx';
import { Outputs } from './Outputs.tsx';
import { ReadOnly } from './ReadOnly.tsx';
import { Secrets } from './Secrets.tsx';
import settings from '../Settings.module.css';

/** What goes into a script, the code, and what comes out of it. */
export function ScriptForm({ step }: { step: ScriptStep }) {
  const { base, state: { view } } = useEditing();
  const why = !may(base, 'script.edit') ? 'right' : view.lockedScripts.includes(step.id) ? 'secret' : null;
  if (why) return <ReadOnly step={step} why={why}><Code step={step} mayWrite={false} /></ReadOnly>;
  return <><Inputs step={step} /><Secrets step={step} /><Code step={step} mayWrite /><Outputs step={step} /></>;
}
const Code = ({ step, mayWrite }: { step: ScriptStep; mayWrite: boolean }) => (
  <section className={settings['section']} aria-label={t('Code')}><h3>{t('Code')}</h3><OpenScript step={step} mayWrite={mayWrite} /></section>
);
