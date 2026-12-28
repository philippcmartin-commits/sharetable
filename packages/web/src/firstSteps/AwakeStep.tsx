import { t } from '@sharetable/shared';
import type { AwakeState } from '@sharetable/shared';
import { StayingAwake } from '../admin/StayingAwake.tsx';

export const AwakeStep = ({ awake, onChanged }: { awake: AwakeState; onChanged: () => void }) => (
  <>
    <p>{t('While this computer sleeps, nobody reaches ShareTable, and automations and backups wait. For one that is there for everybody, we suggest to keep it awake.')}</p>
    <StayingAwake awake={awake} onChanged={onChanged} />
  </>
);
