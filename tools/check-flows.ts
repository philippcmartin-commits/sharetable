import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import type { Browser } from 'playwright-core';
import { build } from 'vite';
import { CHANNEL } from './browser/channel.ts';
import { Client } from './browser/client.ts';
import { startDemo } from './browser/demo.ts';
import { access } from './browser/flows/access.ts';
import { admin } from './browser/flows/admin.ts';
import { ai } from './browser/flows/ai.ts';
import { api } from './browser/flows/api.ts';
import { arrangingFields } from './browser/flows/arrangingFields.ts';
import { automation } from './browser/flows/automation.ts';
import { automationEdits } from './browser/flows/automationEdits.ts';
import { automationInputs } from './browser/flows/automationInputs.ts';
import { automationMail } from './browser/flows/automationMail.ts';
import { automationPhone } from './browser/flows/automationPhone.ts';
import { automationRuns } from './browser/flows/automationRuns.ts';
import { automationUses } from './browser/flows/automationUses.ts';
import { automationWhole } from './browser/flows/automationWhole.ts';
import { backups } from './browser/flows/backups.ts';
import { begin } from './browser/flows/begin.ts';
import { boards } from './browser/flows/boards.ts';
import { buttons } from './browser/flows/buttons.ts';
import { clientAccount } from './browser/flows/clientAccount.ts';
import { clientDashboard } from './browser/flows/clientDashboard.ts';
import { clientLink } from './browser/flows/clientLink.ts';
import { duplicating } from './browser/flows/duplicating.ts';
import { editing } from './browser/flows/editing.ts';
import { errorReport } from './browser/flows/errorReport.ts';
import { exporting } from './browser/flows/exporting.ts';
import { cookiesBlocked } from './browser/flows/cookiesBlocked.ts';
import { daily } from './browser/flows/daily.ts';
import { newWhileOthers } from './browser/flows/newWhileOthers.ts';
import { dashboardDrag } from './browser/flows/dashboardDrag.ts';
import { dashboardSteady } from './browser/flows/dashboardSteady.ts';
import { defaults } from './browser/flows/defaults.ts';
import { desktopApp } from './browser/flows/desktopApp.ts';
import { extensionFrame } from './browser/flows/extensionFrame.ts';
import { extensionKeys } from './browser/flows/extensionKeys.ts';
import { extensionRights } from './browser/flows/extensionRights.ts';
import { extensionWrite } from './browser/flows/extensionWrite.ts';
import { fieldDependencies } from './browser/flows/fieldDependencies.ts';
import { fields } from './browser/flows/fields.ts';
import { firstSteps } from './browser/flows/firstSteps.ts';
import { focus } from './browser/flows/focus.ts';
import { formBuild } from './browser/flows/formBuild.ts';
import { formLink } from './browser/flows/formLink.ts';
import { guidedSetup } from './browser/flows/guidedSetup.ts';
import { helping } from './browser/flows/helping.ts';
import { importing } from './browser/flows/importing.ts';
import { jumping } from './browser/flows/jumping.ts';
import { kept } from './browser/flows/kept.ts';
import { interfaceBuild } from './browser/flows/interfaceBuild.ts';
import { interfaceEdits } from './browser/flows/interfaceEdits.ts';
import { interfaceForm } from './browser/flows/interfaceForm.ts';
import { interfaceNews } from './browser/flows/interfaceNews.ts';
import { interfacePhone } from './browser/flows/interfacePhone.ts';
import { interfaceReader } from './browser/flows/interfaceReader.ts';
import { keys } from './browser/flows/keys.ts';
import { languages } from './browser/flows/languages.ts';
import { large } from './browser/flows/large.ts';
import { linkEditing } from './browser/flows/linkEditing.ts';
import { links } from './browser/flows/links.ts';
import { logs } from './browser/flows/logs.ts';
import { looks } from './browser/flows/looks.ts';
import { mailLinks } from './browser/flows/mailLinks.ts';
import { movingFiles } from './browser/flows/movingFiles.ts';
import { movingZip } from './browser/flows/movingZip.ts';
import { movingAirtable } from './browser/flows/movingAirtable.ts';
import { movingBaserow } from './browser/flows/movingBaserow.ts';
import { network } from './browser/flows/network.ts';
import { interfaceRights } from './browser/flows/interfaceRights.ts';
import { otherBrowser } from './browser/flows/otherBrowser.ts';
import { overview } from './browser/flows/overview.ts';
import { pageButtons } from './browser/flows/pageButtons.ts';
import { pageButtonsAct } from './browser/flows/pageButtonsAct.ts';
import { showingFields } from './browser/flows/showingFields.ts';
import { phone } from './browser/flows/phone.ts';
import { rights } from './browser/flows/rights.ts';
import { scriptCode } from './browser/flows/scriptCode.ts';
import { scriptRuns } from './browser/flows/scriptRuns.ts';
import { scriptSecrets } from './browser/flows/scriptSecrets.ts';
import { shareInterface } from './browser/flows/shareInterface.ts';
import { signing } from './browser/flows/signing.ts';
import { snapshots } from './browser/flows/snapshots.ts';
import { sso } from './browser/flows/sso.ts';
import { structure } from './browser/flows/structure.ts';
import { syncBothWays } from './browser/flows/syncBothWays.ts';
import { syncLinks } from './browser/flows/syncLinks.ts';
import { syncOneWay } from './browser/flows/syncOneWay.ts';
import { timeZones } from './browser/flows/timeZones.ts';
import { together } from './browser/flows/together.ts';
import { tokens } from './browser/flows/tokens.ts';
import { viewLink } from './browser/flows/viewLink.ts';
import { whatsNew } from './browser/flows/whatsNew.ts';
import { windows } from './browser/flows/windows.ts';
import { workspaceAccess } from './browser/flows/workspaceAccess.ts';
import { writing } from './browser/flows/writing.ts';
import { fromFolder, fromSource } from './browser/launch.ts';
import type { Launch } from './browser/launch.ts';
import { Stage } from './browser/stage.ts';
import type { Flow, Site } from './browser/stage.ts';
import { buildProgram, thisSystem } from './build/program.ts';
import { report, root } from './files.ts';

/** The app in the installed Chrome or Edge, against servers of its own. `node tools/check-flows.ts phone` runs only that one. What measures time takes minutes and needs a quiet computer, so it only runs with its name or with `all`.
 * `--edge` takes Edge, also where Chrome is installed.
 * `--older` takes away from the browser what those of 2024 don't have.
 * `--built` first puts the program together as it is installed, and starts that instead of the source. */
const FLOWS: Record<string, Flow> = {
  ai, api, backups, begin, firstSteps, editing, kept, keys, focus, links, together, rights, access, workspaceAccess,
  admin, logs, network, signing, snapshots, structure, fields, defaults, windows, writing, importing, exporting, helping, boards, formBuild, formLink, looks, viewLink, linkEditing, automation, automationEdits, automationInputs,
  automationMail, automationPhone, automationRuns, automationUses, automationWhole, scriptCode, scriptRuns, scriptSecrets, buttons,
  interfaceBuild, interfaceEdits, dashboardDrag, dashboardSteady, arrangingFields, pageButtons, pageButtonsAct, showingFields, interfaceRights, interfaceReader, interfacePhone, interfaceForm, interfaceNews,
  shareInterface, phone, large,
  movingAirtable, movingBaserow, movingFiles, movingZip,
  daily, jumping, newWhileOthers, overview, duplicating, clientAccount, clientDashboard, clientLink, extensionFrame, extensionKeys, extensionRights, extensionWrite,
  syncOneWay, syncBothWays, syncLinks, timeZones,
  fieldDependencies, languages, tokens,
  whatsNew, sso, mailLinks, guidedSetup, cookiesBlocked, otherBrowser, errorReport, desktopApp,
};
// Servers and ways share one process, which can be busy for longer than the quarter of a second that Node gives an address.
setDefaultAutoSelectFamilyAttemptTimeout(9000);
const AT_ONCE = 3;
/** One that hangs doesn't hold up the others, and after so many problems something bigger is wrong than one way. */
const LONGEST_MS = 8 * 60_000;
const MOST_FAILED = 20;
let failed = 0;
let hangs = false;
const folder = mkdtempSync(join(tmpdir(), 'toastable-flows-'));
const app = join(folder, 'app');
const isBuilt = process.argv.includes('--built');
const isOlder = process.argv.includes('--older');
/** The web files. Flows with a program beside them start from the source in both cases. */
const web = isBuilt ? join(folder, 'program/app') : app;
const launch = isBuilt ? fromFolder(join(folder, 'program')) : fromSource(app);
const problems: string[] = [];

async function open(): Promise<Browser> {
  // The browser leaves files in the folder for temporary ones, so it gets one that is deleted.
  const env = { ...process.env, TEMP: folder, TMP: folder, TMPDIR: folder } as Record<string, string>;
  try { return await chromium.launch({ channel: CHANNEL, env }); } catch { return chromium.launch({ channel: 'msedge', env }); }
}
async function siteFor(records: number, name: string, launch: Launch): Promise<Site & { stop: () => Promise<void> }> {
  if (records > 0) return startDemo({ records, launch });
  const data = join(folder, `data-${name}`);
  const running = await launch(data);
  const nobody = new Client(running.url);
  return { ...running, data, workspaceId: '', baseId: '', tables: {} as Site['tables'], fields: new Map(), benId: '', ada: nobody, ben: nobody };
}
async function play(browser: Browser, key: string, flow: Flow): Promise<void> {
  if (failed >= MOST_FAILED) { problems.push(`${key}: not tried any more`); return; }
  const { promise: tooLong, resolve } = Promise.withResolvers<string[]>();
  const timer = setTimeout(() => { hangs = true; resolve([`${key}: ${flow.name}. Not at its end after ${LONGEST_MS / 60_000} minutes`]); }, LONGEST_MS);
  // Also what goes wrong before and after the way itself, such as a server that doesn't start.
  const own = playIt(browser, key, flow).catch((error: unknown) => [`${key}: ${error instanceof Error ? error.stack ?? error.message : String(error)}`]);
  const found = await Promise.race([tooLong, own]);
  clearTimeout(timer);
  if (found.length === 0) return;
  problems.push(...found);
  failed += 1;
  console.log(`flows: ${key} FAILED\n${found.join('\n')}`);
}
/** What is wrong with it. */
async function playIt(browser: Browser, key: string, flow: Flow): Promise<string[]> {
  const began = Date.now();
  const beside = await flow.beside?.();
  const site = await siteFor(flow.records, key, beside ? fromSource(web, beside.options) : launch);
  const stage = new Stage(browser, site, web, isOlder);
  try {
    await flow.run(stage);
    const found = stage.problems.map((problem) => `${key}: ${problem}`);
    if (found.length === 0) console.log(`flows: ${key}, ${flow.name} (${((Date.now() - began) / 1000).toFixed(1)} s)`);
    return found;
  } catch (error) {
    return [`${key}: ${flow.name}. ${error instanceof Error ? error.stack?.split('\n').filter((line) => !line.includes('node_modules')).slice(0, 9).join('\n') : String(error)}`, ...await stage.state(), ...stage.problems.map((problem) => `${key}: ${problem}`)];
  } finally { await stage.close(); await site.stop(); await beside?.stop(); }
}

const wanted = process.argv.slice(2).filter((one) => !one.startsWith('--'));
for (const one of wanted) if (one !== 'all' && !FLOWS[one]) problems.push(`There is no way called "${one}"`);
if (isBuilt) for (const [key, flow] of Object.entries(FLOWS)) if (flow.sourceOnly && (wanted.length === 0 || wanted.includes('all') || wanted.includes(key))) console.log(`flows: ${key} is left out, it only runs without --built`);
const chosen = Object.entries(FLOWS).filter(([key, flow]) => !(isBuilt && flow.sourceOnly) && (wanted.includes('all') || (wanted.length === 0 ? !flow.alone : wanted.includes(key))));
try {
  if (isBuilt) await buildProgram(join(folder, 'program'), [thisSystem()]);
  else await build({ root: `${root}packages/web`, configFile: `${root}packages/web/vite.config.ts`, logLevel: 'error', build: { outDir: app, emptyOutDir: true } });
  const browser = await open();
  try {
    const waiting = chosen.filter(([, flow]) => !flow.alone);
    await Promise.all(Array.from({ length: AT_ONCE }, async () => { for (let next = waiting.shift(); next; next = waiting.shift()) await play(browser, ...next); }));
    for (const [key, flow] of chosen) if (flow.alone) await play(browser, key, flow);
  } finally { await browser.close(); }
} finally { if (existsSync(folder)) rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
report('flows', problems, `${chosen.length} ways through the app`);
if (hangs) process.exit(1);
