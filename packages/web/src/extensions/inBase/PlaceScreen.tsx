import { useEffect, useMemo, useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, ExtensionPlaceView, Id } from '@sharetable/shared';
import { isPassing } from '../../api/patiently.ts';
import { call } from '../../api/call.ts';
import { PageHead } from '../../interfaces/PageHead.tsx';
import { Button } from '../../parts/Button.tsx';
import { Empty, Failed, Loading } from '../../parts/Loading.tsx';
import { useLoad } from '../../parts/useLoad.ts';
import { askAbout } from '../../shell/asked.ts';
import { loadBase, useBase } from '../../state/places.ts';
import { may } from '../../structure/rights.ts';
import notices from '../../view/Notices.module.css';
import { heldInBase } from '../frame/held.ts';
import { OpenedRecord } from '../frame/OpenedRecord.tsx';
import { Pane } from '../frame/Pane.tsx';
import { placeMenu } from './placeActions.ts';

/** An extension beside the tables of a base. */
export default function PlaceScreen({ extensionPlaceId }: { extensionPlaceId: Id<'extensionPlace'> }) {
  const { data: base, error } = useBase();
  if (!base) return error ? <Failed error={error} onRetry={() => { void loadBase(); }} /> : <Loading />;
  if (!base.extensions?.some(({ id }) => id === extensionPlaceId)) return <Empty title={t('There is nothing here')}><p>{t('This extension was deleted, or you can\'t open it.')}</p></Empty>;
  return <Loaded key={extensionPlaceId} base={base} id={extensionPlaceId} />;
}
function Loaded({ base, id }: { base: BaseDescription; id: Id<'extensionPlace'> }) {
  const loaded = useLoad(id, () => call('readExtensionPlace', { params: { baseId: base.id, extensionPlaceId: id } }));
  const { reload } = loaded;
  // Whatever changes in a base changes its description too: the place, its version, fields, and rights.
  const seen = useRef(base);
  useEffect(() => { if (seen.current !== base) { seen.current = base; reload(); } }, [base, reload]);
  // Somebody is working in it, and a request that didn't get through is no reason to end that.
  const last = useRef<ExtensionPlaceView | null>(null);
  if (loaded.data) last.current = loaded.data;
  const view = loaded.data ?? (loaded.state === 'failed' && !isPassing(loaded.error) ? null : last.current);
  if (!view) return loaded.state === 'failed' ? <Failed error={loaded.error} onRetry={reload} /> : <Loading />;
  return <Shown base={base} view={view} />;
}
interface Opened { table: string; recordId: Id<'record'> }
function Shown({ base, view }: { base: BaseDescription; view: ExtensionPlaceView }) {
  const [opened, setOpened] = useState<Opened | null>(null);
  const { use, extension, building } = view;
  const held = useMemo(() => heldInBase(base, use), [base, use]);
  const builds = may(base, 'schema.manage');
  const ask = askAbout(base);
  const isOld = building !== undefined && extension?.newest !== undefined && extension.newest > extension.version;
  const settings = (): void => { ask({ kind: 'extensionPlace', place: view }); };
  const table = opened ? held[opened.table]?.table : undefined;
  return (
    <Pane place={view.id} extensionId={use.extensionId} version={extension?.version ?? null} builds={builds} takesNew={false} held={held} settings={use.settings} timeZone={base.timeZone}
      load={() => call('readPlaceCode', { params: { baseId: base.id, extensionPlaceId: view.id } })} onOpen={(key, recordId) => { setOpened({ table: key, recordId }); }} menu={placeMenu(base, view, ask)}
      head={(tools) => (
        <>
          <PageHead name={view.name} description="">{tools}</PageHead>
          {view.problems.length > 0 && <div role="status" className={notices['notice']}><p>{view.problems.map(({ message }) => `${message.replace(/\.$/, '')}.`).join(' ')}</p>
            {builds && <Button look="quiet" onClick={settings}>{t('Settings')}</Button>}</div>}
          {builds && isOld && <div role="status" className={notices['notice']}><p>{t('There is a newer version of this extension. This place stays with its own until you take the new one.')}</p>
            <Button look="quiet" onClick={settings}>{t('See what is new')}</Button></div>}
        </>
      )}
      beside={opened && table && (
        <OpenedRecord key={table.id} base={base} table={table} shown={table.fields.map(({ id }) => ({ fieldId: id, hidden: false }))} recordId={opened.recordId}
          onOpen={(recordId) => { setOpened({ ...opened, recordId }); }} onClose={() => { setOpened(null); }} />
      )} />
  );
}
