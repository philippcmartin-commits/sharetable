import { locale, t, tCount } from '@sharetable/shared';
import type { AiGroup, AiUse } from '@sharetable/shared';

/** The groups of tools in the order of the screen: what each lets an AI do. For the two that are off at first also why. */
export const AI_GROUP_TEXTS: Readonly<Record<AiGroup, { label: string; text: string }>> = {
  read: { label: t('Read|for an assistant'), text: t('Finds and reads bases, records, comments, history, views and pages.') },
  records: { label: t('Change records'), text: t('Creates, changes, deletes and restores records, and writes comments. What it deletes goes to the trash.') },
  structure: { label: t('Change structure'), text: t('Makes and changes tables, fields, views, forms and drafts of pages. Such changes count for everybody at once. It can’t delete any of them.') },
  automations: { label: t('Automations'), text: t('Reads automations and their runs, and builds drafts. A draft does nothing until it is published.') },
  publishing: {
    label: t('Publish'),
    text: t('Shows pages to their readers, makes automations live and switches them on or off. Off at first, because this reaches people and goes on by itself, without anybody being asked again.'),
  },
  scripts: {
    label: t('Scripts'),
    text: t('Writes code in automations, only with a token made for that. Off at first, because a script can read every record of its base and the secrets of its author, and send them anywhere on the internet.'),
  },
};
/** The same as `AI_INSTRUCTIONS_MAX` and `AI_PATH` in `packages/shared`, where they stand beside schemas. A test compares them. */
export const INSTRUCTIONS_MOST = 10_000;
const DOOR_PATH = '/mcp';
export const TOKEN_PLACE = 'YOUR_TOKEN';

/** `origin`: where the app is open now, so it is an address that works from this device. */
export const doorAddress = (origin: string): string => `${origin}${DOOR_PATH}`;
/** Never with a real token: what is copied often ends up in a file or a chat. */
export const claudeCodeCommand = (address: string): string => `claude mcp add --transport http sharetable ${address} --header "Authorization: Bearer ${TOKEN_PLACE}"`; // no text
export const isOnlyThisComputer = (hostname: string): boolean => /^(?:localhost|.+\.localhost|127(?:\.\d+){3}|\[::1\])$/.test(hostname);

const number = new Intl.NumberFormat(locale());
export const countText = (length: number): string => t('{count} of {most} characters', { count: number.format(length), most: number.format(INSTRUCTIONS_MOST) });
export const callsText = (calls: number): string => (calls === 0 ? t('No calls yet') : tCount(calls, '{count} call in 30 days', '{count} calls in 30 days'));
/** It can call itself anything, so this never sounds as if somebody had checked it. */
export const programText = (program: AiUse['program']): string => (program?.trim() ? t('Calls itself “{name}”', { name: program.trim() }) : t('Didn’t say its name'));
