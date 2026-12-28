import { useEffect, useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { FormError } from '../parts/FormError.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { Check } from '../structure/settings/Setting.tsx';
import { MoveProgress } from './MoveProgress.tsx';
import { findMoves, follow, useMoves } from './moves.ts';
import { isOver } from './moveTexts.ts';

/** The whole base as a file that another ShareTable and other programs can read. The window can be closed meanwhile: the end is told anywhere. */
export function BaseAsFile({ base, onClose }: { base: BaseDescription; onClose: () => void }) {
  const [withFiles, setWithFiles] = useState(true);
  const mine = useMoves().filter(({ kind, baseId }) => kind === 'export' && baseId === base.id);
  const isPacking = mine.some((move) => !isOver(move));
  // What doesn't come this time is found the next time.
  useEffect(() => { findMoves(base.workspaceId).catch(() => {}); }, [base.workspaceId]);
  const { busy, submit, error } = useSubmit(async () => { if (!isPacking) follow(await call('packBase', { params: { baseId: base.id }, body: { withFiles } })); });
  return (
    <Dialog title={t('"{name}" as a ZIP file', { name: base.name })} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Close')}</Button><Button look="main" type="submit" busy={busy || isPacking}>{t('Make the ZIP file')}</Button></>}>
      <p>{t('The whole base in one file: tables, records, shared views, automations, scripts and interfaces. Another ShareTable can make a new base of it, and other programs can read the texts in it.')}</p>
      <Check checked={withFiles} onChange={setWithFiles} hint={withFiles ? t('The file can become very large.') : t('Records only name their files then. Whoever moves the base in doesn’t get them.')}>{t('With attached files')}</Check>
      <p><strong>{t('Everybody who has the file can read everything in it.')}</strong> {t('It isn’t encrypted, the rules of this base don’t count in it, and the names and email addresses of the people in the records are in it too.')}</p>
      <p>{t('Not in it: comments, the history of records, the trash, personal views, roles and rules for access, links to forms, tokens and the values of secrets.')}</p>
      <p>{t('It can be downloaded for a day, or as long as the settings of this server say, but no longer than until the server is started again.')}</p>
      {mine.map(({ id }) => <MoveProgress key={id} id={id} />)}
      <FormError>{error}</FormError>
    </Dialog>
  );
}
