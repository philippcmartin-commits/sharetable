import { t, tCount } from '@sharetable/shared';
import type { RestoreAnswer } from '@sharetable/shared';

/** What to say after something was restored. */
export function restoreMessages(itemName: string, answer: RestoreAnswer): string[] {
  const finalName = answer.name || itemName;
  const renamed = answer.name !== '' && answer.name !== itemName;
  const messages = [renamed ? t('Restored as "{name}".', { name: finalName }) : finalName ? t('"{name}" was restored.', { name: finalName }) : t('Restored.')];
  if (answer.emptiedLinks.length > 0) messages.push(tCount(answer.emptiedLinks.length, '{count} link was emptied.', '{count} links were emptied.'));
  for (const warning of answer.warnings) messages.push(warning);
  return messages;
}
