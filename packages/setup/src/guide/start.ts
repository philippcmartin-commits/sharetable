import { compareVersions } from '../../../shared/src/model/versions.ts';
import { phrase, t } from '../../../shared/src/language/speech.ts';
import { installApp, update, versionOf } from '../install.ts';
import { jobOf } from './context.ts';
import type { Context, Page, Routes } from './context.ts';
import { chooseAgain, homePage } from './home.ts';
import { openHere, toMenu } from './local.ts';
import { lostWords } from './lost.ts';
import { button, buttons, choice, form, note, say, soft } from './parts.ts';
import { REMOVE } from './removal.ts';
import { rentedChoice } from './rented.ts';
import { planFor } from './repair.ts';
import type { Html } from '../window/html.ts';

const connect = () => choice('connect', t('Connect to one that exists'), t('Somebody else runs it, and you have a link from them.'));

function startPage(context: Context): Page {
  const { place, release } = context;
  const [mine, here] = [versionOf(release), place.current];
  if (place.isInstalled && place.isUntried) {
    return { title: t('Toastable is on this computer already'), body: [
      say(t('It has never started so far.')), form('open-here', buttons(button(t('Try again'), { isMain: true }))), chooseAgain(), connect(),
    ] };
  }
  const known = planFor(context);
  if (known) return installedPage(known, mine);
  const isOldApp = place.hasAppOnly && here !== null && compareVersions(mine, here) > 0;
  return { title: t('What do you want to do?'), body: [
    ...(isOldApp ? [form('update-app', say(t('The Toastable app on this computer is version {here}. This file brings version {mine}.', { here, mine })), buttons(button(t('Update the app'), { isMain: true })))] : []),
    choice('computer', t('Create a new Toastable'), t('It will run on this computer, and your tables stay here. You decide whether others can join.')),
    connect(),
    rentedChoice(),
  ] };
}

/** One that is here, whole or damaged. A newer file updates it, the same one repairs it, an older one does neither. */
function installedPage({ found, plan }: NonNullable<ReturnType<typeof planFor>>, mine: string): Page {
  const { version: here, isBroken, asksForTables, lack } = found;
  const repair = (): Html => choice('repair', t('Repair'), t('If it doesn’t start or something is missing. Your tables stay as they are.'));
  return { title: t('Toastable is on this computer already'), body: [
    here === null ? null : say(plan === 'update' ? t('Version {here} is installed. This file brings version {mine}.', { here, mine }) : t('Version {here} is installed. This file has nothing newer.', { here })),
    !isBroken ? null : note('warning', say(plan === 'none' && here !== null
      ? t('A part of it is missing, so it can’t run. This file is too old to repair it: open the setup file of version {here}.', { here })
      : lack !== null ? lostWords(lack) : t('A part of it is missing, so it can’t run. This file puts it back. Your tables stay as they are.'))),
    plan !== 'update' ? null : soft(t('Your tables stay. They are copied first, and if the new version doesn’t start, the old one comes back. Nobody can work with it for about a minute.')),
    plan === 'repair' && isBroken ? repair() : null,
    plan !== 'update' && (asksForTables || isBroken) ? null : buttons(
      plan !== 'update' ? null : form('update', button(t('Update to version {mine}', { mine }), { isMain: true })),
      asksForTables || isBroken ? null : form('open-here', button(t('Open it'), { isMain: plan !== 'update' }))),
    plan === 'repair' && !isBroken ? repair() : null,
    choice('connect', t('Connect to another one'), t('Somebody else runs it, and you have a link from them.')),
  ].filter((part) => part !== null) };
}

export const startRoutes: Routes = {
  '/': { get: (context) => {
    if (context.link === REMOVE) return { to: '/remove' };
    // A website handed a link over. The person sees it and decides.
    if (context.link !== '') return { to: '/connect' };
    return context.mode === 'app' ? homePage(context) : startPage(context);
  } },
  '/update': { post: (context) => {
    // Only the person can say where they are.
    if (planFor(context)?.found.asksForTables) return { to: '/repair' };
    context.work.start(phrase('Updating Toastable'), phrase('The tables are copied, then the new version starts. This can take a few minutes.'), async () => {
      await update(jobOf(context));
      await toMenu(context);
      return openHere(context);
    });
    return { to: '/working' };
  } },
  '/update-app': { post: (context) => {
    context.work.start(phrase('Updating the app'), phrase('This takes a moment.'), async () => { await installApp(jobOf(context)); await toMenu(context); return { to: '/home' }; });
    return { to: '/working' };
  } },
  '/open-here': { post: (context) => {
    context.work.start(phrase('Opening Toastable'), phrase('This takes a moment.'), async () => { await toMenu(context); return openHere(context); });
    return { to: '/working' };
  } },
};
