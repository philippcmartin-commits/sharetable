import { useEffect, useMemo, useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, ExtensionUse, Id, WorkspaceSummary } from '@sharetable/shared';
import { Button } from '../../../parts/Button.tsx';
import { Empty, Failed, Loading } from '../../../parts/Loading.tsx';
import { Select } from '../../../parts/Select.tsx';
import { say } from '../../../parts/Toasts.tsx';
import { openBase, loadBase, useBase } from '../../../state/places.ts';
import { Check, Setting } from '../../../structure/settings/Setting.tsx';
import { firstGap } from '../../choosing/chosen.ts';
import { Needs } from '../../choosing/Connection.tsx';
import type { Runnable, Trouble } from '../../frame/Frame.tsx';
import { heldInBase } from '../../frame/held.ts';
import { Running } from '../../frame/Running.tsx';
import { useRunning } from '../../frame/useRunning.ts';
import { allowAll, keepPreview, keptPreview, onlyReading, previewUse } from './previewUse.ts';
import styles from './Preview.module.css';

interface PreviewProps { extensionId: Id<'extension'>; bases: WorkspaceSummary['bases']; runs: Runnable | null; onTrouble: (trouble: Trouble) => void; onStart: () => void }
/** The extension beside its code, in the same closed frame as everywhere, with tables that the author picks. */
export function Preview({ extensionId, bases, ...rest }: PreviewProps) {
  const [baseId, setBaseId] = useState(() => { const kept = keptPreview(extensionId)?.baseId; return bases.find(({ id }) => id === kept)?.id ?? bases[0]?.id ?? null; });
  // No other place on the screen has a base open, and this comes after the shell has closed the last one: the draft was loaded in between.
  useEffect(() => { openBase(baseId); }, [baseId]);
  useEffect(() => () => { openBase(null); }, []);
  const { data: base, error, id } = useBase();
  if (!baseId) return <Empty title={t('No base for the preview')}><p>{t('The preview needs a base of this workspace that you can open. Make one, even a small one, and come back.')}</p></Empty>;
  if (!base || id !== baseId) return error ? <Failed error={error} onRetry={() => { void loadBase(); }} /> : <Loading />;
  return <WithBase key={baseId} extensionId={extensionId} base={base} bases={bases} onBase={setBaseId} {...rest} />;
}

type Looks = 'app' | 'light' | 'dark';
type Width = 'full' | 'phone';
function WithBase({ extensionId, base, bases, runs, onBase, onTrouble, onStart }: PreviewProps & { base: BaseDescription; onBase: (id: Id<'base'>) => void }) {
  const [chosen, setChosen] = useState<ExtensionUse | null>(() => { const kept = keptPreview(extensionId); return kept?.baseId === base.id ? kept.use : null; });
  const [looks, setLooks] = useState<Looks>('app');
  const [width, setWidth] = useState<Width>('full');
  const [mayChange, setMayChange] = useState(false);
  const [isOpen, setOpen] = useState(false);
  const place = `preview ${extensionId}`; // no text
  const running = useRunning(place);
  const manifest = runs?.manifest ?? null;
  const use = useMemo(() => manifest && previewUse(chosen, extensionId, manifest, base), [chosen, extensionId, manifest, base]);
  const held = useMemo(() => { const all = use ? heldInBase(base, use) : {}; return mayChange ? all : onlyReading(all); }, [base, use, mayChange]);
  useEffect(() => { keepPreview(extensionId, { baseId: base.id, use: chosen }); }, [extensionId, base.id, chosen]);
  const gap = use && manifest ? firstGap(use, manifest, base) : null;
  const change = (make: (now: ExtensionUse) => ExtensionUse): void => { if (use && manifest) setChosen(make(use)); };
  const writes = manifest?.needs.tables.some(({ may }) => may.length > 0) ?? false;
  return (
    <div className={styles['preview']}>
      <header>
        <Button look="quiet" icon="table" aria-expanded={isOpen || gap !== null} onClick={() => { setOpen(!isOpen); }}>{t('Tables')}</Button>
        <Select<Looks> label={t('Colours of the preview')} value={looks} options={[['app', t('As the app')], ['light', t('Light')], ['dark', t('Dark')]]} onChange={setLooks} />
        <Select<Width> label={t('Width of the preview')} value={width} options={[['full', t('Full width')], ['phone', t('Phone')]]} onChange={setWidth} />
        <Button look="quiet" icon="repeat" disabled={!runs} onClick={() => { onStart(); running.start(); }}>{t('Start again')}</Button>
        {writes && <Check checked={mayChange} onChange={setMayChange}>{t('Let it change records')}</Check>}
      </header>
      {mayChange && <p className={styles['warn']}>{t('These are the real records of {base}. What the extension changes here is changed for everybody.', { base: base.name })}</p>}
      {(isOpen || gap) && (
        <section aria-label={t('Tables of the preview')} className={styles['tables']}>
          <p>{t('Only for this preview, and only for you. What it gets on a page or in a base is chosen there.')}</p>
          <Setting label={t('Base')}><Select<string> label={t('Base')} value={base.id} options={bases.map(({ id, name }) => [id, name])} onChange={(id) => { onBase(id as Id<'base'>); }} /></Setting>
          {gap && <p role="status">{gap}</p>}
          {use && manifest && <Needs base={base} use={use} manifest={manifest} onChange={(make) => { change((now) => {
            const next = make(now);
            // Another table begins with nothing allowed, as everywhere. Here the switch above decides about that.
            return { ...next, sources: next.sources.map((one) => { const [need, before] = [manifest.needs.tables.find(({ key }) => key === one.key), now.sources.find(({ key }) => key === one.key)];
              return need && before?.source.tableId !== one.source.tableId ? allowAll(need, one, base) : one; }) };
          }); }} />}
        </section>
      )}
      <div className={styles['stage']} data-width={width}>
        {!runs || !use ? <Empty title={t('Nothing to show yet')}><p>{t('As soon as the code has no more mistakes, the extension stands here.')}</p></Empty>
          : <Running state={running} place={place} runs={runs} held={held} settings={use.settings} timeZone={base.timeZone} theme={looks === 'app' ? undefined : looks} onTrouble={onTrouble}
            onOpen={() => { say(t('The extension opens a record. On a page or in a base its window comes up now.'), { topic: 'extension' }); }} />}
      </div>
    </div>
  );
}
