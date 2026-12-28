import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, ExtensionPlaceView, ExtensionUse, UsableExtension } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { Button } from '../../parts/Button.tsx';
import { Dialog } from '../../parts/Dialog.tsx';
import { Failed, Loading } from '../../parts/Loading.tsx';
import { FormError } from '../../parts/FormError.tsx';
import { NameDialog } from '../../parts/NameDialog.tsx';
import { TextField } from '../../parts/TextField.tsx';
import { useLoad } from '../../parts/useLoad.ts';
import { useSubmit } from '../../parts/useSubmit.ts';
import { freeName } from '../../structure/freeName.ts';
import { firstGap, manifestFor, suggestUse } from '../choosing/chosen.ts';
import { Connection } from '../choosing/Connection.tsx';
import { ExtensionToAdd } from '../choosing/ExtensionToAdd.tsx';
import { useVersions } from '../choosing/usable.ts';
import { createPlace, savePlace } from './placeActions.ts';
import type { AskingPlace } from './placeActions.ts';
import styles from '../choosing/Choosing.module.css';

/** The dialogs for extensions beside the tables. */
export default function PlaceDialogs({ base, asking, onClose }: { base: BaseDescription; asking: AskingPlace; onClose: () => void }) {
  if (asking.kind === 'newExtensionPlace') return <NewPlace base={base} onClose={onClose} />;
  const { place } = asking;
  if (asking.kind === 'renameExtensionPlace') return <NameDialog title={t('Rename the extension')} name={place.name} onSave={(name) => savePlace(base.id, place.id, { name })} onClose={onClose} />;
  return <OpenSettings base={base} place={place} onClose={onClose} />;
}
/** First which one, then what it gets. Nothing is made before both are known. */
function NewPlace({ base, onClose }: { base: BaseDescription; onClose: () => void }) {
  const [chosen, setChosen] = useState<UsableExtension | null>(null);
  const [use, setUse] = useState<ExtensionUse | null>(null);
  if (use && chosen) {
    const name = freeName(chosen.name, (base.extensions ?? []).map((one) => one.name));
    return <Settings key="use" base={base} title={t('Add {name}', { name: chosen.name })} button={t('Add')} name={name} use={use} onSave={(next, wanted) => createPlace(base.id, wanted || name, next)} onClose={onClose} />;
  }
  return (
    <Dialog title={t('Add an extension')} onClose={onClose} onSubmit={() => { if (chosen) setUse(suggestUse(chosen.id, chosen.newest, chosen.manifest, base)); }}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" disabled={!chosen}>{t('Next')}</Button></>}>
      <p>{t('It stands beside the tables, for everybody who can open the base. Each person sees only the records that they may see anyway.')}</p>
      <ExtensionToAdd baseId={base.id} chosen={chosen} onChange={setChosen} />
    </Dialog>
  );
}
function OpenSettings({ base, place, onClose }: { base: BaseDescription; place: Pick<ExtensionPlaceView, 'id' | 'name'>; onClose: () => void }) {
  const loaded = useLoad(place.id, () => call('readExtensionPlace', { params: { baseId: base.id, extensionPlaceId: place.id } }));
  // What is read once stays: something newer mustn't replace what somebody is choosing. Saving notices the difference.
  const [first, setFirst] = useState<ExtensionPlaceView | null>(null);
  if (!first && loaded.data) setFirst(loaded.data);
  if (!first) return <Dialog title={place.name} onClose={onClose}>{loaded.state === 'failed' ? <Failed error={loaded.error} onRetry={loaded.reload} /> : <Loading />}</Dialog>;
  const { building } = first;
  return <Settings base={base} title={t('Settings of {name}', { name: place.name })} button={t('Save')} use={first.use} view={first} onClose={onClose}
    onSave={(use) => savePlace(base.id, place.id, { use, ...(building ? { ifRevision: building.revision } : {}) })} />;
}

interface SettingsProps {
  base: BaseDescription; title: string; button: string; /** Only for a new one. */ name?: string; use: ExtensionUse; view?: ExtensionPlaceView;
  onSave: (use: ExtensionUse, name: string) => Promise<void>; onClose: () => void;
}
function Settings({ base, title, button, name: first, use: before, view, onSave, onClose }: SettingsProps) {
  const [use, setUse] = useState(before);
  const [name, setName] = useState(first ?? '');
  const versions = useVersions(base.id, use.extensionId);
  const { busy, submit, error } = useSubmit(async () => { await onSave(use, name.trim()); onClose(); });
  const manifest = manifestFor(use, versions.of?.versions ?? []);
  const gap = manifest ? firstGap(use, manifest, base) : null;
  // As long as nothing was changed they are about what is on the screen.
  const known = use === before && view ? [...view.problems, ...view.building?.hints ?? []] : [];
  return (
    <Dialog size="l" title={title} onClose={onClose} onSubmit={submit} actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy} disabled={!use.extensionId}>{button}</Button></>}>
      {first !== undefined && <TextField label={t('Name')} value={name} onChange={setName} maxLength={255} autoComplete="off" />}
      {known.length > 0 && <ul role="status" className={styles['open']}>{known.map(({ message }) => <li key={message}>{message}</li>)}</ul>}
      <Connection base={base} use={use} versions={versions} onChange={(make) => { setUse(make); }} />
      {gap && <p className={styles['soft']}>{gap} {t('You can also save now and do it later. Until then the extension has nothing to show there.')}</p>}
      <FormError>{error}</FormError>
    </Dialog>
  );
}
