import { t } from '@sharetable/shared';
import type { InterfaceSummary, PageSummary } from '@sharetable/shared';
import { Button } from '../parts/Button.tsx';
import { goTo } from '../state/place.ts';
import type { InterfacePlace } from '../state/place.ts';
import { may } from '../structure/rights.ts';
import { ShareButton } from './share/ShareButton.tsx';
import styles from './InterfaceScreen.module.css';

/** Above a page, for whoever may change or share it: that this is what readers have, the way to the builder, and the window for sharing. */
export const ForBuilders = ({ place, page, inside }: { inside: InterfaceSummary; place: InterfacePlace; page: PageSummary | undefined }) => (
  <div className={styles['builders']}>
    <p>{page?.building?.hasChanges ? t('This is what readers see. There are changes that they don\'t have yet.') : t('This is what readers see.')}</p>
    <ShareButton inside={inside} />
    {may(inside, 'interface.edit') && <Button look="quiet" icon="pencil" onClick={() => { goTo({ ...place, recordId: null, item: null, filter: null, isBuilding: true }); }}>{t('Edit page')}</Button>}
  </div>
);
