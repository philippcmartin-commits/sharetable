import { t } from '@sharetable/shared';
import { say } from '../parts/Toasts.tsx';

/** What is asked of something open here: `insist` saves the own version, also over another one. */
interface Insisting { insist(): Promise<boolean> }

/** The editor is closed and its last changes aren't saved. They are still here, as long as this message is. */
export function tellLost(name: string, open: () => Insisting): void {
  say(t('The last changes of "{name}" could not be saved.', { name }), { bad: true, action: { label: t('Save mine anyway'), run: () => {
    void open().insist().then((isSaved) => { if (isSaved) say(t('"{name}" is saved as you left it.', { name })); else tellLost(name, open); });
  } } });
}
