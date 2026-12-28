import { t } from '@sharetable/shared';
import { Go } from '../shell/Go.tsx';
import { useAiSettings } from './aiDoor.ts';

/** On other screens: that no program with an AI can connect, or with `forScripts` that they can, but write no scripts. Only people who manage the settings can know. */
export function AiHint({ className, forScripts = false }: { className?: string | undefined; forScripts?: boolean }) {
  const settings = useAiSettings();
  if (!settings) return null;
  const { isOn, groups } = settings;
  if (isOn ? !forScripts || (groups.scripts && groups.automations) : forScripts) return null;
  return (
    <p className={className}>
      {isOn ? t('Programs with an AI can’t write scripts at the moment, whatever their token may do.') : t('Programs with an AI can’t connect at the moment.')}{' '}
      <Go to={{ page: 'admin', section: 'ai' }}>{t('Change this in the settings for AI')}</Go>
    </p>
  );
}
