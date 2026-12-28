import { isSameCommand, isStillThere } from './system.ts';

/**
 * Whether the system starts our program by itself. `off`: somebody has switched it off, and it stays so. `damaged`: the system still wants to start it, but what
 * it would start is lost, so putting that back switches nothing on. `missing`: nothing is there, and nobody can tell whether that is damage or a choice, so the person is asked.
 * `foreign`: under our name something else is started, another ShareTable or another program. It is never changed, started or taken away.
 */
export type Autostart = 'on' | 'off' | 'damaged' | 'missing' | 'foreign';

interface Entry { /** The ShareTable that it starts. null: none, or that can't be read. */ command: string | null; /** It starts something that is no ShareTable. */ isOther: boolean; isEnabled: boolean }
/** Tests look at paths of other systems. */
type IsThere = (command: string) => boolean;
function judge({ command, isOther, isEnabled }: Entry, ours: string, isWindows: boolean, isThere: IsThere): Autostart {
  if (isOther) return 'foreign';
  if (command === null) return isEnabled ? 'damaged' : 'missing';
  if (isSameCommand(command, ours, isWindows)) return isEnabled ? 'on' : 'off';
  // What a ShareTable left that is gone is in nobody's way.
  return isThere(command) ? 'foreign' : 'missing';
}

/** A task is one whole thing: its switch is in it. */
export const ofTask = (xml: string | null, command: string | null, ours: string, isThere: IsThere = isStillThere): Autostart => (xml === null ? 'missing'
  : judge({ command, isOther: command === null && /<(Command|ComHandler|SendEmail|ShowMessage)[\s>]/.test(xml), isEnabled: !/<Enabled>\s*false\s*<\/Enabled>/.test(xml) }, ours, true, isThere));
/** systemd switches on with a link in another folder. If only the link is left, the file it leads to got lost. */
export const ofUnit = (unit: string | null, command: string | null, isLinked: boolean, ours: string, isThere: IsThere = isStillThere): Autostart =>
  // A path without its end was ours, and nobody can start it.
  judge({ command, isOther: command === null && /^ExecStart=(?!"[^"\n]*$)[^\n]*\S/m.test(unit ?? ''), isEnabled: isLinked }, ours, false, isThere);
/** launchd starts whatever lies in the folder, unless it stands in a list of what is switched off. */
export const ofAgent = (agent: string | null, command: string | null, isDisabled: boolean, ours: string, isThere: IsThere = isStillThere): Autostart => (agent === null ? 'missing'
  : judge({ command, isOther: command === null && (agent.startsWith('bplist') || /<key>Program(Arguments)?<\/key>[^]*<\/plist>/.test(agent)), isEnabled: !isDisabled }, ours, false, isThere));

/** What `launchctl print-disabled` says. Older Macs write "true" in place of "disabled". */
export const isInDisabledList = (said: string, label: string): boolean => said.split('\n').some((line) => line.includes(`"${label}"`) && /=>\s*(disabled|true)\s*$/.test(line.trimEnd()));
