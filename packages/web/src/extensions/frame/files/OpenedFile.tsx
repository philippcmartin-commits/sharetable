import { lazy, Suspense } from 'react';
import type { FileShown } from './wireFiles.ts';

const FileViewer = lazy(() => import('../../../files/FileViewer.tsx'));

/** A file that an extension has opened, in the viewer of the app. The extension doesn't learn what somebody does there. */
export function OpenedFile({ shown, onShow }: { shown: FileShown | null; onShow: (shown: FileShown | null) => void }) {
  if (!shown) return null;
  return <Suspense><FileViewer files={shown.files} renew={shown.renew} openId={shown.id} onOpen={(id) => { onShow({ ...shown, id }); }} onClose={() => { onShow(null); }} /></Suspense>;
}
