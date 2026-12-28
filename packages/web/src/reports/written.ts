import { browserIn, faultOf, mailWith, reportText, systemIn, t } from '@sharetable/shared';

/** What the report is made of. `windows`: what `askWindows` found out. */
interface Given { error: unknown; where: string; version: string | null; now: Date; doing?: string; windows?: string }
export const written = ({ error, where, version, now, doing = '', windows = '' }: Given): string => reportText({
  version: version ?? '', system: systemIn(navigator.userAgent, windows), browser: browserIn(navigator.userAgent), where, now, fault: error === null ? null : faultOf(error), doing,
});
export const mailFor = (to: string, text: string): { href: string; isWhole: boolean } => mailWith({ to, subject: 'ShareTable: error report', text, instead: t('Paste the report here. It is copied already.') }); // no text

/** Only Chrome and Edge can say which Windows it is, and only on a page with https or on this computer. */
interface Asked { userAgentData?: { getHighEntropyValues(names: string[]): Promise<{ platformVersion?: string }> } }
export const askWindows = async (): Promise<string> => (await (navigator as Asked).userAgentData?.getHighEntropyValues(['platformVersion']).catch(() => null))?.platformVersion ?? '';
