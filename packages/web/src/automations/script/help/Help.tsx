import { useMemo, useState } from 'react';
import { SCRIPT_REFERENCE } from '@sharetable/script-runner/reference';
import { t } from '@sharetable/shared';
import { Button } from '../../../parts/Button.tsx';
import { TextField } from '../../../parts/TextField.tsx';
import { signatureOf } from '../code/kinds.ts';
import type { ScriptKind } from '../code/kinds.ts';
import type { World } from '../code/world.ts';
import { exampleOf, namedFor } from './examples.ts';
import { CHAPTERS } from './helpTexts.ts';
import styles from './Help.module.css';

const titleOf = ({ name }: ScriptKind): string => (name === null ? t('Everywhere') : name.replace('typeof ', ''));
/** Everything a script can use, each function with an example that has the names of this base. `onInsert`: null where nothing can be written. */
export function Help({ world, onInsert }: { world: World; onInsert: ((example: string) => void) | null }) {
  const [asked, setAsked] = useState('');
  const named = useMemo(() => namedFor(world), [world]);
  const words = asked.toLowerCase().split(/\s+/).filter(Boolean);
  const fits = (...texts: string[]): boolean => { const all = texts.join(' ').toLowerCase(); return words.every((word) => all.includes(word)); };
  const kinds = SCRIPT_REFERENCE.map((kind) => ({ kind, members: kind.members.filter(({ name, text }) => fits(titleOf(kind), name, text)) })).filter(({ members }) => members.length > 0);
  const chapters = CHAPTERS.filter(({ title, lines }) => fits(title, ...lines));
  return (
    <div className={styles['help']}>
      <TextField label={t('Search the help')} type="search" value={asked} autoComplete="off" onChange={setAsked} />
      {chapters.map(({ title, lines }, index) => (
        <details key={title} open={words.length > 0 || index === 0 || undefined}><summary>{title}</summary><ul>{lines.map((line) => <li key={line}>{line}</li>)}</ul></details>
      ))}
      {kinds.length > 0 && <h3>{t('What a script can use')}</h3>}
      {kinds.map(({ kind, members }) => (
        <details key={kind.name ?? ''} open={words.length > 0 || undefined}>
          <summary><span className={styles['kind']}>{titleOf(kind)}</span> <span>{kind.text}</span></summary>
          <dl>
            {members.map((member) => {
              const example = exampleOf(kind.name, member.name, named);
              return (
                <div key={member.name}>
                  <dt><b>{member.name}</b>{member.kind === 'value' ? `: ${member.gives}` : signatureOf(member)}</dt>
                  <dd>{member.text}
                    {example && <pre tabIndex={0} aria-label={t('Example for {name}', { name: member.name })}>{example}</pre>}
                    {example && onInsert && <Button look="quiet" aria-label={t('Insert the example for {name}', { name: member.name })} onClick={() => { onInsert(`${example}\n`); }}>{t('Insert')}</Button>}
                  </dd>
                </div>
              );
            })}
          </dl>
        </details>
      ))}
      {kinds.length + chapters.length === 0 && <p role="status">{t('Nothing in the help has these words.')}</p>}
    </div>
  );
}
