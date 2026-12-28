import { t } from '@sharetable/shared';
import type { AwakeState, Settings } from '@sharetable/shared';
import { messageOf } from '../api/ApiError.ts';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { say } from '../parts/Toasts.tsx';

const AWAKE: Record<AwakeState, string> = {
  off: t('Off. The computer goes to sleep as its settings say, and nobody can use ShareTable meanwhile.'),
  asked: t('Switched on. Waiting for the system to agree.'),
  on: t('On. The computer doesn’t go to sleep by itself. Closing a laptop still sends it to sleep, and its battery empties sooner.'),
  notPossible: t('Switched on, but the system doesn’t allow it. Change its settings for saving energy instead.'),
};
/** Whether the computer may go to sleep, and the switch for it. */
export function StayingAwake({ awake, onChanged }: { awake: AwakeState; onChanged: () => void }) {
  const keepAwake = (on: boolean): void => {
    const body: Partial<Settings> = { keepAwake: on };
    call('updateSettings', { body }).then(onChanged, (error: unknown) => { say(messageOf(error), { bad: true }); });
  };
  return (
    <>
      <p role="status">{AWAKE[awake]}</p>
      <div><Button onClick={() => { keepAwake(awake === 'off'); }}>{awake === 'off' ? t('Keep this computer awake') : t('Let it sleep again')}</Button></div>
    </>
  );
}
