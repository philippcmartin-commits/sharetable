import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { t } from '../../../shared/src/language/speech.ts';
import { browserIn } from '../../../shared/src/reports/browser.ts';
import { faultIn, faultOf } from '../../../shared/src/reports/fault.ts';
import type { Fault } from '../../../shared/src/reports/fault.ts';
import { mailWith, reportsToIn } from '../../../shared/src/reports/mail.ts';
import { reportText } from '../../../shared/src/reports/report.ts';
import { versionOf } from '../install.ts';
import { Refusal } from '../refusal.ts';
import { h } from '../window/html.ts';
import type { Html } from '../window/html.ts';
import type { Asked } from '../window/server.ts';
import type { Answer, Context, Page, Routes } from './context.ts';
import { lastErrors } from './lastErrors.ts';
import { button, buttons, form, goTo, say, soft } from './parts.ts';
import { NotConnected } from './reasons.ts';
import { systemName, thisComputer, withoutNames } from './thisComputer.ts';

/** `report`: about what has just failed. `report-home`: about a ShareTable that doesn't run. */
type About = 'report' | 'report-home';
/** With every sign written in the longest way it still fits into a form (`../window/server.ts`). */
const LONGEST = 1500;

/** The address stands in the `package.json` of the program, so whoever builds a version of their own changes it there. */
function reportsTo({ release }: Context): string | null {
  try { return reportsToIn(JSON.parse(readFileSync(join(release, 'package.json'), 'utf8'))); } catch { return null; }
}
/** The way to the report. null: there is nobody to send it to. */
export const offerReport = (context: Context, about: About = 'report'): Html | null => (reportsTo(context) === null ? null : goTo(about, t('Send an error report')));

/** Our own word for it stands in the code, while the message may name folders and servers. */
const reasonOf = (error: unknown): string | null => (error instanceof Refusal ? error.why : error instanceof NotConnected ? error.failure : null);
/** null: nothing has failed, so there is nothing to tell. */
function whatFailed({ place, work, mode }: Context, about: About): { where: string; fault: Fault | null } | null {
  if (about === 'report-home') {
    const problem = place.isInstalled ? place.state?.problem : undefined;
    return { where: 'app, first page', fault: problem === undefined ? null : faultIn(problem) }; // no text
  }
  if (work.problem === null) return null;
  // The words as they stand in the code. What was filled into them isn't looked at.
  return { where: `${mode}, ${typeof work.title === 'string' ? work.title : work.title.text}`, fault: faultOf(work.problem, reasonOf(work.problem)) };
}

function reportPage(context: Context, asked: Asked, about: About): Answer {
  const to = reportsTo(context);
  if (to === null) return null;
  const failed = whatFailed(context, about);
  if (failed === null) return { to: '/' };
  const doing = (asked.form.get('doing') ?? '').slice(0, LONGEST);
  const here = thisComputer();
  const text = reportText({
    version: versionOf(context.release), system: systemName(here), browser: browserIn(asked.agent ?? ''), where: failed.where, now: new Date(), doing,
    fault: failed.fault && withoutNames(failed.fault, here), logs: lastErrors(context.place).map(({ name, faults }) => ({ name, faults: faults.map((fault) => withoutNames(fault, here)) })),
  });
  return pageWith(about, to, text, doing);
}
function pageWith(about: About, to: string, text: string, doing: string): Page {
  const mail = mailWith({ to, subject: 'ShareTable: error report', text, instead: t('Paste the report here. It is copied already.') }); // no text
  const alsoCopies = mail.isWhole ? {} : { 'data-copy': 'report', 'data-done': t('The report is copied. Paste it into the mail.') };
  return { title: t('Send an error report'), body: [
    say(t('The report goes to the people who make ShareTable. You send it with your own mail, so they see your email address. ShareTable itself sends nothing.')),
    form(about,
      h('label', { class: 'field', for: 'doing' }, t('What were you doing? (optional)')), h('textarea', { id: 'doing', name: 'doing', rows: 3, maxlength: LONGEST }, doing),
      buttons(button(t('Put it into the report')))),
    h('h2', {}, h('label', { for: 'report' }, t('The whole report'))),
    h('textarea', { id: 'report', class: 'code', readonly: true, rows: 14, spellcheck: 'false', lang: 'en' }, text),
    soft(t('Names, contents of tables, addresses and passwords are left out. Read it all the same before you send it.')),
    buttons(
      h('a', { class: 'button main', href: mail.href, ...alsoCopies }, t('Open my mail program')),
      h('button', { type: 'button', 'data-copy': 'report', 'data-done': t('Copied') }, t('Copy the report')),
      goTo(about === 'report' ? 'problem' : 'home', t('Back'))),
    h('p', {}, t('If no mail program opens, copy the report and send it to {address}.', { address: to })),
    soft(t('Not for security holes: the file SECURITY.md of the project says where those go.')),
  ] };
}
const showing = (about: About) => (context: Context, asked: Asked): Answer => reportPage(context, asked, about);
export const reportRoutes: Routes = {
  '/report': { get: showing('report'), post: showing('report') },
  '/report-home': { get: showing('report-home'), post: showing('report-home') },
};
