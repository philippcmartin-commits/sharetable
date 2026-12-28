import { t } from '@sharetable/shared';
import type { DraftStep } from '@sharetable/shared';
import { may } from '../../../structure/rights.ts';
import { useEditing, useScope, useStepChange } from '../../editing.ts';
import { isPill, piecesOf } from '../../values/pieces.ts';
import { pillName, pillText } from '../../values/pillNames.ts';
import { ValueField } from '../../values/ValueField.tsx';
import styles from '../Settings.module.css';
import { WideSetting } from './WideSetting.tsx';

type EmailStep = Extract<DraftStep, { type: 'sendEmail' }>;
type Part = 'to' | 'cc' | 'replyTo' | 'subject' | 'text';
const RECEIVERS = { takes: 'receivers' } as const;
const TEXT = { takes: 'text' } as const;
const PARTS: readonly { part: Part; name: string; hint?: string }[] = [
  { part: 'to', name: t('To|of an email'), hint: t('Addresses with a comma between them, or a field with an address or people.') }, { part: 'cc', name: t('Copy to') },
  { part: 'replyTo', name: t('Answers go to'), hint: t('Empty: to the address that this installation sends from.') }, { part: 'subject', name: t('Subject') },
  { part: 'text', name: t('Text'), hint: t('**bold**, *italic*, # heading, - list and [words](https://…) for a link work here. In values they stay as they are.') },
];
/** Who gets it and what is in it. Without the right it can only be read. */
export function EmailForm({ step }: { step: EmailStep }) {
  const { base } = useEditing();
  const scope = useScope(step.id);
  const change = useStepChange(step);
  if (!may(base, 'mail.send')) {
    const said = (part: Part): string => piecesOf(step[part]).map((piece) => (isPill(piece) ? `[${pillText(pillName(piece, scope))}]` : piece)).join('');
    return (
      <>
        <p className={styles['notice']}>{t('You can read this email but not change it, and not publish an automation with it. That needs the right "Send emails", and whoever manages the access to this base can give it to you.')}</p>
        <dl className={styles['read']}>{PARTS.filter(({ part }) => (part !== 'cc' && part !== 'replyTo') || said(part) !== '').map(({ part, name }) => <div key={part}><dt>{name}</dt><dd>{said(part) || t('nothing yet')}</dd></div>)}</dl>
      </>
    );
  }
  return (
    <>
      {PARTS.map(({ part, name, hint }) => (
        <WideSetting key={part} label={name} hint={hint}>
          <ValueField label={name} scope={scope} long={part === 'text'} target={part === 'subject' || part === 'text' ? TEXT : RECEIVERS} value={step[part]} onChange={(value) => { change({ [part]: value }, part); }} />
        </WideSetting>
      ))}
      <p className={styles['note']}>{t('It always comes from the address of this installation, with the name of the automation. Everybody who gets it sees the others.')}</p>
    </>
  );
}
