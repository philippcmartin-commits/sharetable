import { t } from '@toastable/shared';
import type { PageQuestion } from '../../askPage.ts';
import { askPage } from '../../askPage.ts';
import { call } from '../../../api/call.ts';
import { Button } from '../../../parts/Button.tsx';
import { Dialog } from '../../../parts/Dialog.tsx';
import { Failed, Loading } from '../../../parts/Loading.tsx';
import { NameDialog } from '../../../parts/NameDialog.tsx';
import { useLoad } from '../../../parts/useLoad.ts';
import { loadInterfaces } from '../../../state/interfaces.ts';
import { ShareWindow } from '../../share/ShareWindow.tsx';
import { NewInterface, NewPage } from '../new/NewPage.tsx';
import { LookAs } from '../share/LookAs.tsx';
import { AboutInterface } from './AboutInterface.tsx';
import { LookOfInterface } from './LookOfInterface.tsx';

const close = (): void => { askPage(null); };
/** The dialog for what was asked about interfaces and pages. */
export default function PageQuestions({ question }: { question: PageQuestion }) {
  const { baseId } = question;
  if (question.kind === 'renamePage') {
    const { inside, page } = question;
    return <NameDialog title={t('Rename page')} name={page.name} onClose={close} onSave={async (name) => { await call('updatePage', { params: { baseId, interfaceId: inside.id, pageId: page.id },
      body: { name } }); await loadInterfaces(); }} />;
  }
  if (question.kind === 'about') return <AboutInterface baseId={baseId} inside={question.inside} onClose={close} />;
  if (question.kind === 'look') return <LookOfInterface baseId={baseId} inside={question.inside} onClose={close} />;
  if (question.kind === 'share') return <ShareWindow interfaceId={question.inside.id} baseId={baseId} onClose={close} />;
  return <WithBase question={question} />;
}
/** On a page of an interface the tables aren't loaded, so these fetch them. */
function WithBase({ question }: { question: Exclude<PageQuestion, { kind: 'renamePage' | 'about' | 'look' | 'share' }> }) {
  const base = useLoad(question.baseId, () => call('readBase', { params: { baseId: question.baseId } }));
  if (!base.data) {
    return (
      <Dialog title={question.kind === 'newInterface' ? t('New interface') : question.inside.name} onClose={close} actions={<Button onClick={close}>{t('Close')}</Button>}>
        {base.state === 'failed' ? <Failed error={base.error} onRetry={base.reload} /> : <Loading />}
      </Dialog>
    );
  }
  switch (question.kind) {
    case 'newInterface': return <NewInterface base={base.data} onClose={close} />;
    case 'newPage': return <NewPage base={base.data} inside={question.inside} onClose={close} />;
    case 'lookAs': return <LookAs base={base.data} inside={question.inside} onClose={close} />;
  }
}
