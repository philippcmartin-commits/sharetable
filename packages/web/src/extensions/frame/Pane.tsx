import { useState } from 'react';
import type { ReactNode } from 'react';
import { t } from '@sharetable/shared';
import type { ExtensionCode } from '@sharetable/shared';
import pages from '../../interfaces/Pages.module.css';
import { Button } from '../../parts/Button.tsx';
import { Empty, Failed, Loading } from '../../parts/Loading.tsx';
import { MenuButton } from '../../parts/Menu.tsx';
import type { MenuItem } from '../../parts/Menu.tsx';
import { changesOf } from '../../table/openChanges.ts';
import notices from '../../view/Notices.module.css';
import { UndoButtons } from '../../view/UndoButtons.tsx';
import type { Frame } from './Frame.tsx';
import type { AllHeld } from './held.ts';
import { Running } from './Running.tsx';
import { useCode } from './useCode.ts';
import { useRunning } from './useRunning.ts';
import styles from './Pane.module.css';

interface PaneProps {
  /** The ID of the page or of the place in the base. */ place: string; /** null: none is chosen, or it is gone. */ version: number | null; extensionId: string | null;
  load: () => Promise<ExtensionCode>; /** This person can choose another one. */ builds: boolean; /** A new version is shown at once, as in a draft. */ takesNew: boolean;
  held: AllHeld; settings: Readonly<Record<string, unknown>>; timeZone: string; onOpen: Parameters<typeof Frame>[0]['onOpen'];
  menu?: readonly MenuItem[]; /** A record that is open. */ beside: ReactNode;
  /** The line above it. `tools`: undo, and the menu. */ head: (tools: ReactNode) => ReactNode;
}
/** An extension where people use it: the line above, the frame, and what is said when it can't run. */
export function Pane({ place, version, extensionId, load, builds, takesNew, held, settings, timeZone, onOpen, menu = [], beside, head }: PaneProps) {
  const { code, error, isOld, reload } = useCode({ of: `${place} ${extensionId}`, version, load, takesNew });
  const running = useRunning(place);
  const [changed, setChanged] = useState<string | null>(null);
  const writable = held[changed ?? ''] ?? Object.values(held).find(({ may }) => may.length > 0);
  const tools = (
    <>
      <span className={styles['space']} />
      {writable && <UndoButtons key={`${writable.base.id} ${writable.table.id}`} changes={changesOf({ baseId: writable.base.id, tableId: writable.table.id })} />}
      <MenuButton label={t('More about this extension')} items={[...code ? [{ label: t('Start again'), icon: 'repeat' as const, onSelect: running.start }] : [], ...menu]}
        head={code && <p className={styles['about']}><strong>{code.name}</strong>{t('Version {version}', { version: String(code.version) })}</p>} />
    </>
  );
  const inside = version === null ? <Empty title={t('No extension here')}><p>{builds ? t('Choose one in the settings.') : t('Whoever made this has not chosen an extension, or it was deleted.')}</p></Empty>
    : !code ? (error ? <Failed error={error} onRetry={reload} /> : <Loading />)
    : <Running state={running} place={place} runs={code} held={held} settings={settings} timeZone={timeZone} onOpen={onOpen} onChanged={setChanged} />;
  return (
    <>
      {head(tools)}
      {isOld && <div role="status" className={notices['notice']}><p>{t('There is a new version of this extension.')}</p><Button look="quiet" onClick={reload}>{t('Take it')}</Button></div>}
      <div className={pages['screen']}><div className={pages['records']}>{inside}</div>{beside}</div>
    </>
  );
}
