import { t } from '@sharetable/shared';
import type { BaseDescription, FieldDescription, Id, TableDescription } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { Sure } from '../../parts/Sure.tsx';
import { loadBase } from '../../state/places.ts';
import type { Linking } from './items.ts';
import { LinkHere } from './LinkHere.tsx';
import { MakeLink } from './MakeLink.tsx';

interface LinkingProps { base: BaseDescription; table: TableDescription; field: FieldDescription; what: Linking; /** A field was made. */ onSaved?: ((id: Id<'field'>) => void) | undefined; onClose: () => void }
/** Everything about links in a table that is a copy. */
export default function LinkingDialog({ base, table, field, what, onSaved, onClose }: LinkingProps) {
  switch (what) {
    case 'real': return <MakeLink {...{ base, table, field, onClose }} />;
    case 'names': case 'plain': return <LinkHere {...{ base, table, onSaved, onClose }} names={what === 'names' ? field : null} />;
    case 'stop': return <Sure title={t('Let "{field}" follow the names no longer?', { field: field.name })} look="main" button={t('Stop following')} onClose={onClose}
      text={t('It becomes an ordinary link and keeps all it has. New names in the other base are no longer linked. To begin again you have to make a new link.')} onYes={async () => {
        await call('unlinkSyncNames', { params: { baseId: base.id, syncId: table.sync!.id, fieldId: field.id } });
        await loadBase();
      }} />;
  }
}
