import { locale, t } from '@sharetable/shared';
import type { MailProblem } from '@sharetable/shared';

const count = new Intl.NumberFormat(locale());

/** One sentence for each reason a mail did not go out: what is wrong and what to check. */
export const MAIL_PROBLEM_TEXTS: Record<MailProblem, string> = {
  cannotConnect: t('The mail server cannot be reached. Check the host, the port and that the server is running.'),
  tooSlow: t('The mail server took too long to answer. Check the host, the port and the connection.'),
  certificateRefused: t('The certificate of the mail server was refused. Check that the host name matches the certificate and that the certificate is valid.'),
  noEncryption: t('The mail server offered no encryption in this way. Check the encryption setting and the port.'),
  signInRefused: t('The mail server refused the sign-in. Check the user name and the password.'),
  senderRefused: t('The mail server refused the sender address. Check that this address may send through this server.'),
  recipientRefused: t('The mail server refused the recipient. Check your own address in your account and whether this server delivers to it.'),
  contentRefused: t('The mail server refused the mail. Check the sender address and the rules of the server.'),
  notUnderstood: t('The mail server answered in a way ShareTable does not understand. Check that the host is a mail server and that the encryption fits its port.'),
  stopped: t('The sending was stopped. Try again later.'),
  unconfirmed: t('The mail server got the whole mail but never said that it took it. It may have arrived, so it is not sent again.'),
};

/** The sentence for a problem, with the number the mail server answered in brackets if there is one. */
export const mailProblemText = (problem: MailProblem, code: number | null): string =>
  (code === null ? MAIL_PROBLEM_TEXTS[problem] : `${MAIL_PROBLEM_TEXTS[problem]} (${count.format(code)})`);
