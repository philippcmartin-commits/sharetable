import { t } from '../../../shared/src/language/speech.ts';
import { CopyRefused } from '../folders.ts';
import { Refusal } from '../refusal.ts';
import type { Failure } from '../join/find.ts';
import { h } from '../window/html.ts';
import type { Html } from '../window/html.ts';
import type { Page } from './context.ts';
import { buttons, goTo, say, soft } from './parts.ts';

/** A server behind a link that wasn't found or isn't to be trusted. */
export class NotConnected extends Error { readonly failure: Failure; /** Where to try again. */ readonly back: string; constructor(failure: Failure, back = 'connect') { super(failure); this.failure = failure; this.back = back; } }

/** What happened, and what the person can do about it. */
interface Reason { title: string; what: string; next: string; /** Where to try again. */ back: string; /** What the program said, for whoever helps. */ details?: string }

function ofInstalling(error: Refusal): Reason {
  const details = error.message;
  const title = t('This didn’t work');
  switch (error.why) {
    case 'dataPath': return {
      title, back: 'data', what: t('This is not the whole name of a folder on this computer.'),
      next: t('Write all of it, such as {example}.', { example: process.platform === 'win32' ? 'D:\\ShareTable data' : '/home/you/sharetable-data' }),
    };
    case 'dataInProgram': return { title, back: 'data', what: t('The tables can’t be in the folder of the program, or the other way round.'), next: t('Choose a folder of its own for the tables.') };
    case 'dataOnNetwork': return { title, back: 'data', what: t('The tables can’t be on another computer or a network drive. That damages them.'), next: t('Choose a folder on this computer. Backups may go to the network drive.') };
    case 'dataInCloud': return { title, back: 'data', what: t('This folder is copied to a cloud, such as OneDrive or Dropbox. That damages the tables.'), next: t('Choose a folder that no cloud copies. Backups may go to the cloud.') };
    case 'dataIsFile': return { title, back: 'data', what: t('This is a file and no folder.'), next: t('Choose a folder. If it doesn’t exist yet, ShareTable makes it.') };
    case 'dataClosed': return { title, back: 'data', what: t('Your account may not work in this folder.'), next: t('Choose another one, best in your own folder on this computer.') };
    case 'dataIsCopy': return {
      title, back: 'data', what: t('This is a copy that ShareTable has made itself, and not the folder of your tables.'),
      next: error instanceof CopyRefused && error.real !== null ? t('Your tables are probably in {folder}.', { folder: error.real })
        : t('A backup can’t be used as it is. Choose another folder first, then bring the backup back into it.'),
    };
    case 'elsewhere': return {
      title, back: './', details, what: t('There is a ShareTable in another folder of this computer already.'),
      next: t('Open “ShareTable” in the menu to use it. Whoever set it up can update it or make a second one: the text below says how.'),
    };
    case 'tablesUnknown': return { title, back: 'repair', details, what: t('ShareTable doesn’t know where your tables are.'), next: t('Go back and say in which folder they are. Nothing was changed.') };
    case 'tablesMissing': return {
      title: t('ShareTable doesn’t find your tables'), back: 'repair', details,
      what: t('They are no longer in the folder where they were. ShareTable wasn’t started, because it would look as if you had no tables. Nothing was changed.'),
      next: t('Are they on another disk? Plug it in and open ShareTable again. Otherwise go back and say in which folder they are, or bring back a backup.'),
    };
    case 'tablesDamaged': return {
      title: t('Your tables are damaged'), back: 'repair', details,
      what: t('The file with your tables is damaged or empty. ShareTable doesn’t start with it, because it would look as if you had no tables. Nothing was changed.'),
      next: t('Go back. There you can bring back a backup, or say where other tables are.'),
    };
    case 'inUse': return {
      title, back: './', details, what: t('The files of ShareTable can’t be exchanged, because a program still uses them. They are as before.'),
      next: t('Close all windows of ShareTable or restart the computer, then try again.'),
    };
    case 'stillBroken': return {
      title: t('ShareTable still doesn’t start'), back: './', details, what: t('The program is whole again, but it doesn’t start or doesn’t answer. Your tables are where they were, and nothing in them was changed.'),
      next: t('Restart the computer and open ShareTable again. If that doesn’t help, show somebody the text below: it says why.'),
    };
    case 'folderNotEmpty': return { title, back: './', details, what: t('The folder for the program has other things in it.'), next: t('Move them somewhere else, then try again.') };
    case 'portUsed': return { title, back: 'data', details, what: t('Another program uses the place where ShareTable wants to answer.'), next: t('Try again. ShareTable then looks for another one.') };
    case 'busy': return { title, back: './', what: t('Another window or command of ShareTable is still working on it.'), next: t('Wait until it is done, then try again.') };
    case 'full': return { title, back: './', what: t('There is less than 1 GB of free space on this disk.'), next: t('Delete something or empty the recycle bin, then try again.') };
    case 'fullForCopy': return { title, back: './', details, what: t('There is too little free space for a copy of your tables. Nothing was changed.'), next: t('Delete something or empty the recycle bin, then try again.') };
    case 'doesNotRun': return {
      title, back: './', details, what: t('This version doesn’t run on this computer. Nothing was changed.'),
      next: t('You need Windows 10 or 11, or a newer Mac or Linux. A virus scanner can also be in the way: look whether it reports something, then try again.'),
    };
    case 'doesNotStart': return { title, back: './', details, what: t('ShareTable is installed, but it doesn’t start.'), next: t('Restart the computer and open ShareTable again. If that doesn’t help, show somebody the text below.') };
    case 'wentBack': return {
      title: t('The old version is back'), back: './', details, what: t('The new version didn’t start. So the old one runs again, and your tables are as before.'),
      next: t('You can go on working. Show the text below to whoever gave you the new version.'),
    };
    case 'notDecided': return { title, back: './', details, what: t('The last update hasn’t come to its end yet.'), next: t('Open ShareTable, wait a minute, then try again.') };
    case 'sameVersion': return { title: t('Nothing to do'), back: './', what: t('This version is installed already.'), next: t('You can close this window.') };
  }
}
function ofConnecting({ failure, back }: NotConnected): Reason {
  switch (failure) {
    case 'notFound': return {
      back, title: t('Nobody answers there'), what: t('No ShareTable answers at its addresses.'),
      next: t('Is the other computer on? Are you in the same network, for example the same Wi-Fi? If both are true, its firewall may keep you out: ask the person who runs it.'),
    };
    case 'otherCertificate': return {
      back, title: t('Not connected, because something is wrong'), what: t('Something answers at this address, but it can’t prove to be the ShareTable that the link is for. Nothing was sent to it.'),
      next: t('Ask the person who runs it for a new link, best by phone or in person. If the new one doesn’t work either, somebody in this network may be pretending to be this ShareTable.'),
    };
    case 'notAllowed': return {
      back, title: t('Not connected, for your safety'), what: t('The certificate behind this link is not one that ShareTable makes. It could be misused to fake other websites. Nothing was installed.'),
      next: t('Don’t use this link. Tell the person who runs the ShareTable: a certificate from version 0.2.0 has to be made anew, on the page “Network”. If you don’t know who sent the link, delete it.'),
    };
    case 'notTrusted': return {
      back, title: t('Not connected, because something is wrong'), what: t('The certificate of this server doesn’t fit its address, or it is no longer valid. Nothing was sent to it.'),
      next: t('Look whether date and time of both computers are right. Then ask the person who runs it for a new link.'),
    };
    case 'noShareTable': return { back, title: t('This is no ShareTable'), what: t('Something else answers at this address.'), next: t('Ask the person who runs it for a new link. Its address may have changed.') };
  }
}
export function reasonFor(error: unknown): Reason {
  if (error instanceof Refusal) return ofInstalling(error);
  if (error instanceof NotConnected) return ofConnecting(error);
  return {
    title: t('This didn’t work'), back: './', details: error instanceof Error ? error.message : String(error),
    what: t('Something went wrong that ShareTable didn’t expect.'), next: t('Try again. If it happens again, show somebody the text below.'),
  };
}

/** `offer`: the way to a report for the people who make ShareTable. */
export function problemPage(error: unknown, offer: Html | null = null): Page {
  const { title, what, next, back, details } = reasonFor(error);
  return { title, body: [
    h('div', { role: 'alert' }, say(what)), h('h2', {}, t('What you can do')), say(next),
    ...(details === undefined ? [] : [soft(t('For whoever helps you:')), h('pre', { class: 'card code' }, details)]),
    buttons(goTo(back, t('Back'), true), error instanceof Refusal && error.why === 'sameVersion' ? null : offer),
  ] };
}
