interface Address { address: string; name: string }
interface Mail {
  /** Stays the same when it is sent again, so a mailbox can notice a second copy. */ id: string; from: Address; to: Address | readonly Address[]; cc?: readonly Address[];
  /** Where an answer goes, if not to the sender. */ replyTo?: Address | null; subject: string; text: string; /** The same as `text`, for mailboxes that show it. */ html?: string; at: Date;
}

/**
 * A mail as it goes over the wire: headers in ASCII, the text as base64. Names and subjects come from people, so nothing of them can begin
 * a header of its own: every control sign becomes a space, and everything that isn't plain is written as an encoded word (RFC 2047).
 */
export function composeMail({ id, from, to, cc = [], replyTo, subject, text, html, at }: Mail): string {
  const domain = from.address.slice(from.address.lastIndexOf('@') + 1);
  return [
    // The head of a mail is for programs: no text.
    `From: ${person(from)}`, `To: ${people([to].flat())}`, ...(cc.length > 0 ? [`Cc: ${people(cc)}`] : []), ...(replyTo ? [`Reply-To: ${person(replyTo)}`] : []), `Subject: ${headerText(subject)}`,
    `Date: ${at.toUTCString().replace('GMT', '+0000')}`, `Message-ID: <${id}@${domain}>`, // no text
    // So that nobody's "I am on holiday" answers.
    'Auto-Submitted: auto-generated', 'X-Auto-Response-Suppress: All',
    'MIME-Version: 1.0', ...(html === undefined ? part('plain', text) : twoForms(id, text, html)), '',
  ].join('\r\n');
}
/** Mailboxes take the last one that they can show. In base64 there is no "--", so neither text can end its own part. */
function twoForms(id: string, text: string, html: string): string[] {
  const boundary = `part-${id}`;
  return [`Content-Type: multipart/alternative; boundary="${boundary}"`, '', `--${boundary}`, ...part('plain', text), `--${boundary}`, ...part('html', html), `--${boundary}--`]; // no text
}
const part = (kind: 'plain' | 'html', text: string): string[] => [
  `Content-Type: text/${kind}; charset=utf-8`, 'Content-Transfer-Encoding: base64', '', // no text
  ...inLines(Buffer.from(text.toWellFormed().replace(/\r?\n/g, '\r\n'), 'utf8').toString('base64')),
];

const inLines = (base64: string): string[] => base64.match(/.{1,76}/g) ?? [''];
const oneLine = (text: string): string => text.toWellFormed().replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').trim();
/** In a name before an address, more signs have a meaning than in a subject. */
const person = ({ address, name }: Address): string => { const shown = oneLine(name); return shown === '' ? `<${address}>` : `${/^[A-Za-z0-9 ]{1,60}$/.test(shown) ? shown : encodedWords(shown)} <${address}>`; };
/** Everybody in "To" can have closed their account since. */
const people = (all: readonly Address[]): string => (all.length === 0 ? 'undisclosed-recipients:;' : all.map(person).join(',\r\n ')); // no text
function headerText(text: string): string {
  const shown = oneLine(text);
  return /^[\x20-\x7e]{0,60}$/.test(shown) && !shown.includes('=?') ? shown : encodedWords(shown);
}
/** Each word is at most 75 signs long and has whole letters only. */
function encodedWords(text: string): string {
  const words: string[] = [''];
  for (const letter of text) {
    const last = words.at(-1) ?? '';
    if (Buffer.byteLength(last + letter) > 45) words.push(letter); else words[words.length - 1] = last + letter;
  }
  return words.map((word) => `=?utf-8?B?${Buffer.from(word, 'utf8').toString('base64')}?=`).join('\r\n ');
}
