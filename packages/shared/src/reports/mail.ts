/**
 * The longest `mailto:` that every way takes. Windows is the one that ends first: internet addresses there end at 2083 signs (`INTERNET_MAX_URL_LENGTH` in wininet.h); Chrome let nothing over 2048
 * through to another program for years (`kMaxUrlLength` in its external_protocol_handler.cc), and people measured 2046 with Outlook. What is longer is cut or opens nothing.
 * Linux takes 131072 signs for one part of a command (`MAX_ARG_STRLEN`, execve(2)), and for a Mac no number is written down. The shortest is taken for all three: the page may be open on another system.
 */
const LONGEST_LINK = 2000;

/** Where error reports go: `bugs.email` of a `package.json`. null: there is none, or it is more than one plain address. */
export function reportsToIn(manifest: unknown): string | null {
  const email = (manifest as { bugs?: { email?: unknown } | null } | null)?.bugs?.email;
  return typeof email === 'string' && email.length <= 200 && /^[\w.+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(email) ? email : null;
}
/** Opens the person's own mail program with everything filled in. `isWhole` false: the report is too long for that, so the mail says `instead`, and the person pastes the report. */
export function mailWith({ to, subject, text, instead }: { to: string; subject: string; text: string; instead: string }): { href: string; isWhole: boolean } {
  const encoded = (words: string): string => encodeURIComponent(words.toWellFormed().replace(/\r?\n/g, '\r\n'));
  const link = (body: string): string => `mailto:${encoded(to).replace('%40', '@')}?subject=${encoded(subject)}&body=${encoded(body)}`;
  const whole = link(text);
  return whole.length <= LONGEST_LINK ? { href: whole, isWhole: true } : { href: link(instead), isWhole: false };
}
