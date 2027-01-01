import { t } from '@toastable/shared';
import type { Id } from '@toastable/shared';
import { call } from '../../../api/call.ts';
import { behindPage } from '../../../api/door.ts';
import { Button } from '../../../parts/Button.tsx';
import { say, tell } from '../../../parts/Toasts.tsx';
import { useBuilding, usePart } from '../building.ts';
import { useChosenField } from './chosen.ts';

/** Opens the first record of what the settings are about, because its fields are arranged in it. On a dashboard a click on a record only chooses the list around it. */
export function OpenOne() {
  const { base, interfaceId, pageId, item, open } = useBuilding();
  const { opener } = useChosenField();
  const part = usePart();
  if (!part?.table) return null;
  const { source } = part.part;
  const show = async (): Promise<void> => {
    // The server finds it by the draft that it has.
    await open.flush();
    const { records: [first] } = await call('listRecords', { params: { baseId: behindPage({ baseId: base.id, interfaceId, pageId, item, isDraft: true }), tableId: source.tableId }, body: { size: 1, fields: [] } });
    if (first) opener.current?.(item, first.id as Id<'record'>); else say(t('There is no record yet that could be opened.'));
  };
  return <Button icon="drag" onClick={() => { tell(show()); }}>{t('Arrange them in a record')}</Button>;
}
