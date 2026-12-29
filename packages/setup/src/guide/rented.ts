import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { t } from '../../../shared/src/language/speech.ts';
import { hostOf } from '../server/prepare.ts';
import { h } from '../window/html.ts';
import type { Html } from '../window/html.ts';
import type { Context, Page, Routes } from './context.ts';
import { answer, button, buttons, choice, form, goTo, note, problemNote, say, soft, toCopy } from './parts.ts';

const SYSTEMS = ['linux', 'windows', 'mac'] as const;
type System = (typeof SYSTEMS)[number];
const FILES: Record<System, string> = { linux: 'Toastable-Setup.run', windows: 'Toastable-Setup.exe', mac: 'Toastable.dmg' };
const EXAMPLE = 'tables.example.com';

export const rentedChoice = (): Html => choice('rented', t('Set one up on a rented server'), t('It is there at any time, also when this computer is off. This program says step by step what to do.'));

/** Where the setup files of all systems are. null: nobody has said where this program is published. */
function downloads({ release }: Context): string | null {
  try {
    const { repository } = JSON.parse(readFileSync(join(release, 'package.json'), 'utf8')) as { repository?: unknown };
    const [, project] = /^github:([\w.-]+\/[\w.-]+)$/.exec(typeof repository === 'string' ? repository : '') ?? [];
    return project === undefined ? null : `https://github.com/${project}/releases/latest`;
  } catch { return null; }
}

function askPage(given: { system?: string | undefined; host?: string | undefined } = {}, wrong?: string): Page {
  const { system = 'linux', host = '' } = given;
  const one = (value: System, name: string, meaning: string): Html => answer('system', value, value === system, name, meaning);
  return { title: t('A rented server'), body: [
    wrong === undefined ? null : problemNote(wrong),
    say(
      t('Toastable needs a whole computer, not only web space. Providers call it a “virtual server”, “cloud server” or “VPS”. The smallest one with 2 GB of memory and 20 GB of disk is enough to begin. What it costs, the provider says.'),
    ),
    h('details', {}, h('summary', {}, t('Is a rented server right for you?')), h('ul', {},
      h('li', {}, t('Yes, if people from different places work with it, or if clients open it at any time.')),
      h('li', {}, t('No, if everybody sits in the same office, or if you only want to try it. Then this computer is enough, and you can move your tables to a server later with a backup.')),
      h('li', {}, t('A server needs somebody who looks after it: updates of its system, and backups that also lie somewhere else.')))),
    form('rented',
      h('fieldset', {}, h('legend', {}, t('Which system does the server have?')),
        one('linux', 'Linux', t('The usual choice, and the cheapest. Take Ubuntu 24.04 or Debian 13 if you are asked.')), // no text
        one('windows', 'Windows Server', t('The same setup file as on this computer, opened on the server.')), // no text
        one('mac', 'Mac', t('The same as on any other Mac.'))), // no text
      h('label', { class: 'field', for: 'host' }, t('At which address shall people open it?')),
      h('input', { type: 'text', id: 'host', name: 'host', value: host, placeholder: EXAMPLE, required: true, spellcheck: 'false', autocomplete: 'off', 'aria-describedby': wrong === undefined ? 'about' : 'wrong about' }),
      h('p', { class: 'soft', id: 'about' }, t('A word of your choice in front of a domain that belongs to you. Your website and your email stay as they are.')),
      buttons(button(t('Show me the steps'), { isMain: true }), goTo('./', t('Back')))),
  ].filter((part) => part !== null) };
}

const step = (title: string, ...inside: (Html | null)[]): Html => h('li', {}, h('h2', {}, title), inside);
function stepsPage(context: Context, system: System, host: string): Page {
  const steps = { linux: linuxSteps, windows: tunnelSteps, mac: tunnelSteps }[system](context, host, system);
  return { title: t('Toastable at {address}', { address: host }), body: [
    say(t('Nothing is changed on this computer. Leave this window open and do one step after the other.')),
    h('ol', { class: 'steps' }, steps),
    note('warning', say(t('Then set up backups in the admin area of Toastable, into a folder that is copied somewhere else. If the provider loses the server, everything on it is gone.'))),
    note('plain', say(t('You have a Toastable already and want to take its tables along? Make a backup there with a password, copy its folder to the server, and bring it back there before you make an account.'))),
    buttons(goTo(`rented?${new URLSearchParams({ system, host }).toString()}`, t('Back'))),
  ] };
}
const theFile = (context: Context, system: System): (Html | null)[] => {
  const page = downloads(context);
  return [say(t('You need the file “{file}” of Toastable.', { file: FILES[system] })), page === null ? null : toCopy('downloads', t('You find it here'), page)];
};
function linuxSteps(context: Context, host: string): Html[] {
  return [
    step(t('Rent the server'),
      say(t('Take Ubuntu 24.04 or Debian 13. The provider tells you its address, four numbers such as 203.0.113.7, and how to sign in.')),
      say(t('If the provider has a firewall of its own, let in 22, 80 and 443 there.'))),
    step(t('Let the address lead to it'), say(
    t('Where your domain is managed, add an entry of the kind “A” for {address}, with the four numbers of the server. Some want only the part in front of your domain. It can take up to an hour until everybody knows it.', { address: host }),
    )),
    step(t('Copy the file to the server'), ...theFile(context, 'linux'),
      soft(t('If the server has an ARM processor, take “Toastable-Setup-arm64.run”. The provider says so where you choose the server.')),
      say(t('Type this in the terminal of this computer, in the folder with the file, with the numbers of your server:')),
      toCopy('copy', t('For the terminal of this computer'), `scp ${FILES.linux} root@203.0.113.7:`)), // no text
    step(t('Install it'),
      say(t('Sign in on the server, and then type the second line there. It says what it will do and asks before it begins.')),
      toCopy('sign-in', t('For the terminal of this computer'), 'ssh root@203.0.113.7'),
      toCopy('install', t('For the server'), `sudo sh ${FILES.linux} server ${host}`)), // no text
    step(t('Make the first account'),
      say(t('At the end the server shows an address with a code. Open it: you are the first admin. Then switch on a second factor under “Your account”, because the page for signing in is on the internet now.'))),
    step(t('Later: a new version'), say(t('Copy the new file to the server and type the same line again. The tables are copied first and stay.'))),
  ];
}
function tunnelSteps(context: Context, host: string, system: System): Html[] {
  return [
    step(t('Open its screen'), say(system === 'windows'
      ? t('Connect with “Remote Desktop”, as your provider describes it.')
      : t('Connect with “Screen Sharing”, or as your provider describes it.'))),
    step(t('Open the setup file there'), ...theFile(context, system),
      say(t('Choose “{first}” and then “{second}”.', { first: t('Create a new Toastable'), second: t('One that people reach over the internet') }))),
    step(t('Make the address'),
      say(t('The setup leads you through it. It uses a free tunnel of Cloudflare to {address}, so nothing has to be opened in a firewall. Your domain has to be managed at Cloudflare for that.', { address: host }))),
    step(t('Let it run'), say(system === 'windows'
      ? t('Close the window of “Remote Desktop”, but don’t sign out: Toastable runs as long as your account is signed in. After a restart of the server, sign in once.')
      : t('Lock the screen, but don’t sign out: Toastable runs as long as your account is signed in. After a restart, sign in once.'))),
  ];
}

export const rentedRoutes: Routes = {
  '/rented': {
    get: (_, { query }) => askPage({ system: query.get('system') ?? undefined, host: query.get('host') ?? undefined }),
    post: (_, { form: given }) => {
      const [system, typed] = [SYSTEMS.find((one) => one === given.get('system')), given.get('host') ?? ''];
      if (!system) return askPage({ host: typed }, t('Choose one of them.'));
      const host = hostOf(typed);
      if (host === null) return askPage({ system, host: typed }, t('Write the whole address without anything else, for example: {example}', { example: EXAMPLE }));
      return { to: `/rented-steps?${new URLSearchParams({ system, host }).toString()}` };
    },
  },
  '/rented-steps': { get: (context, { query }) => {
    const [system, host] = [SYSTEMS.find((one) => one === query.get('system')), hostOf(query.get('host') ?? '')];
    return system && host !== null ? stepsPage(context, system, host) : { to: '/rented' };
  } },
};
