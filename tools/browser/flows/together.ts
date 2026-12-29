import { cell, panel, shows, until } from '../stage.ts';
import type { Flow } from '../stage.ts';

export const together: Flow = {
  name: 'two people see changes, comments and notifications of each other', records: 60,
  async run(stage) {
    const [ada, ben] = await Promise.all([stage.signIn('ada', stage.projects), stage.signIn('ben', stage.projects)]);
    await cell(ben, 2, 0).waitFor();
    await cell(ada, 2, 0).click();
    await ada.keyboard.type('Seen by both');
    await ada.keyboard.press('Enter');
    await shows(cell(ben, 2, 0), 'Seen by both');

    await cell(ada, 2, 0).click();
    await ada.keyboard.press('Space');
    await panel(ada).getByRole('tab', { name: 'Comments' }).click();
    await panel(ada).getByLabel('Write a comment').pressSequentially('@be');
    await ada.getByRole('option', { name: 'Ben Okoye' }).waitFor();
    await ada.keyboard.press('Enter');
    await ada.keyboard.type('is this right?');
    const unread = async (): Promise<number> => Number(/, (\d+) unread/.exec(await ben.getByRole('button', { name: /^Notifications/ }).getAttribute('aria-label') ?? '')?.[1] ?? 0);
    const before = await unread();
    await ada.keyboard.press('ControlOrMeta+Enter');
    await until(unread, (now) => now === before + 1, 'The number at the bell goes up by one');
    await ben.getByRole('button', { name: /^Notifications/ }).click();
    await ben.getByText('@Ben Okoye is this right?').click();
    await panel(ben).getByRole('article').getByText('is this right?').waitFor();
    await until(unread, (now) => now === before, 'Opening it marks it as read');
    await panel(ben).getByRole('button', { name: 'Reply' }).click();
    await ben.keyboard.type('Yes.');
    await ben.keyboard.press('ControlOrMeta+Enter');
    await panel(ada).getByRole('article').getByText('Yes.').waitFor();
  },
};
