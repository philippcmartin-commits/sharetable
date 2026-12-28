import { t } from '@sharetable/shared';
import { Sure } from '../../parts/Sure.tsx';

/** Somebody is about to delete a step that they may not write. The server would refuse it when "Undo" brings it back. */
export const LoseStep = ({ name, why, isEmail, onYes, onClose }: { name: string; why: string; isEmail: boolean; onYes: () => void; onClose: () => void }) => (
  <Sure
    title={t('Delete "{name}"?', { name })} button={t('Delete')} onClose={onClose} onYes={() => { onYes(); return Promise.resolve(); }}
    text={isEmail
      ? t('There is an email in it. {why}, so you can\'t bring it back, not even with "Undo". A version that was published goes on running until somebody publishes again.', { why })
      : t('There is a script in it. {why}, so you can\'t bring it back, not even with "Undo". A version that was published goes on running until somebody publishes again.', { why })}
  />
);
